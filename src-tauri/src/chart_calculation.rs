//! Versioned chart-calculation command behind an `EphemerisProvider` port.
//!
//! The command carries one UTC instant and one geographic position and returns
//! geocentric positions and house cusps. It reads no file chosen by the WebView,
//! opens no network connection and stores nothing: the request lives only for
//! the duration of the call and is never logged.
//!
//! Astronomy stays behind the port. The VirgoStars-Ephemeris adapter is an
//! optional Cargo feature; the default build has no provider and says so.
use serde::{Deserialize, Serialize};

pub const PROTOCOL_VERSION: u8 = 1;
/// Calendar years accepted, astronomical numbering (year 0 is 1 BC). Which of them a provider can
/// actually calculate is the provider's own limit, reported as a failed calculation.
const MIN_YEAR: i32 = 1900;
const MAX_YEAR: i32 = 2033;
const MAX_LAT_MICRO: i32 = 90_000_000;
const MAX_LNG_MICRO: i32 = 180_000_000;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ChartRequestV1 {
    pub protocol_version: u8,
    /// `YYYY-MM-DDTHH:MM:SS[.fff]Z`, proleptic Gregorian, UTC only.
    pub utc_iso: String,
    pub lat_micro: i32,
    pub lng_micro: i32,
    /// Optional, more expensive local sunrise/sunset calculation.
    #[serde(default)]
    pub include_solar_events: bool,
    #[serde(default)]
    pub include_previous_new_moon: bool,
    #[serde(default)]
    pub include_fixed_stars: bool,
}

/// A request that passed every range check. Providers never see raw input.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ValidatedRequest {
    pub year: i32,
    pub month: u32,
    pub day: u32,
    /// Decimal hours of the UTC day, `0.0 <= h < 24.0`.
    pub hour: f64,
    pub latitude_deg: f64,
    pub longitude_deg: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BodyPositionV1 {
    pub id: &'static str,
    pub longitude_deg: f64,
    pub latitude_deg: f64,
    pub distance_au: f64,
    pub longitude_speed: f64,
    pub latitude_speed: f64,
    pub distance_speed: f64,
    pub right_ascension_deg: f64,
    pub declination_deg: f64,
    /// Which data the engine actually used for this body, never the one requested.
    pub ephemeris_source: &'static str,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HouseSystemV1 {
    pub id: &'static str,
    pub cusps_deg: [f64; 12],
    pub ascendant_deg: f64,
    pub mc_deg: f64,
    pub armc_deg: f64,
    pub vertex_deg: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChartSnapshotV1 {
    pub julian_day_ut: f64,
    pub house_angle_context: Option<HouseAngleContextV1>,
    pub bodies: Vec<BodyPositionV1>,
    pub houses: Vec<HouseSystemV1>,
    /// Requested but not computable with the available data. Never substituted.
    pub unavailable_bodies: Vec<&'static str>,
    pub unavailable_house_systems: Vec<&'static str>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HouseAngleContextV1 {
    pub tt_julian_day: f64,
    pub true_obliquity_deg: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProviderInfoV1 {
    pub id: &'static str,
    pub engine_version: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChartResponseV1 {
    pub protocol_version: u8,
    /// `ok`, `provider_unavailable`, `invalid_request`, `out_of_range` (a valid date beyond what the
    /// provider can calculate) or `calculation_failed`.
    pub status: &'static str,
    pub provider: Option<ProviderInfoV1>,
    pub chart: Option<ChartSnapshotV1>,
    pub solar_day: Option<SolarDayV1>,
    pub previous_new_moon_longitude_deg: Option<f64>,
    pub fixed_stars: Option<Vec<FixedStarV1>>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FixedStarV1 {
    pub hipparcos:bool,
    pub id: u32, pub name: String, pub longitude_deg: f64, pub latitude_deg: f64,
    pub magnitude: Option<f64>, pub true_altitude_deg: f64, pub azimuth_south_west_deg: f64,
    pub approximate:bool,
    pub constellation:Option<String>,
    pub interpretations: std::collections::BTreeMap<String,String>,
}

/// UT Julian days bracketing the requested instant; no event is fabricated at polar sites.
#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SolarDayV1 { pub sunrise_jd_ut:f64, pub sunset_jd_ut:f64, pub next_sunrise_jd_ut:f64 }

/// Deliberately opaque: provider diagnostics may echo paths or inputs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ProviderError;

/// The two bodies whose returns are searched.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Luminary {
    Sun,
    Moon,
}

pub trait EphemerisProvider: Send + Sync {
    fn info(&self) -> ProviderInfoV1;
    /// Whether the date is inside what this provider can calculate. A date the program accepts can still
    /// lie beyond a provider's range; that is reported as such, not as a generic failure.
    fn covers(&self, _request: &ValidatedRequest) -> bool {
        true
    }
    fn chart(&self, request: &ValidatedRequest) -> Result<ChartSnapshotV1, ProviderError>;
    fn solar_day(&self, _request: &ValidatedRequest) -> Result<Option<SolarDayV1>, ProviderError> { Ok(None) }
    fn previous_new_moon_longitude(&self, _request: &ValidatedRequest) -> Result<Option<f64>, ProviderError> { Ok(None) }
    fn fixed_stars(&self, _request: &ValidatedRequest) -> Result<Option<Vec<FixedStarV1>>, ProviderError> { Ok(None) }
    /// Apparent geocentric ecliptic longitude of a luminary, degrees in `[0, 360)`.
    /// Providers that cannot answer keep this default and searches report a failure.
    fn luminary_longitude(&self, _body: Luminary, _julian_day_ut: f64) -> Result<f64, ProviderError> {
        Err(ProviderError)
    }
}

fn digits(text: &str) -> Option<u32> {
    if text.is_empty() || !text.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    text.parse().ok()
}

fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if (year % 4 == 0 && year % 100 != 0) || year % 400 == 0 => 29,
        2 => 28,
        _ => 0,
    }
}

/// Strict parser: no offsets, no leap seconds, no lenient separators.
pub fn validate(request: &ChartRequestV1) -> Option<ValidatedRequest> {
    validate_years(request, MIN_YEAR, MAX_YEAR)
}

/// Archive civil instants can be recalculated through the historical provider.
pub(crate) fn validate_archive(request: &ChartRequestV1) -> Option<ValidatedRequest> {
    validate_years(request, 1, 3000)
}

fn validate_years(request: &ChartRequestV1, min_year: i32, max_year: i32) -> Option<ValidatedRequest> {
    if request.protocol_version != PROTOCOL_VERSION
        || request.lat_micro.unsigned_abs() > MAX_LAT_MICRO as u32
        || request.lng_micro.unsigned_abs() > MAX_LNG_MICRO as u32
    {
        return None;
    }
    let text = request.utc_iso.as_str();
    if !text.is_ascii() || text.len() < 20 || text.len() > 24 || !text.ends_with('Z') {
        return None;
    }
    let bytes = text.as_bytes();
    if bytes[4] != b'-' || bytes[7] != b'-' || bytes[10] != b'T' || bytes[13] != b':' || bytes[16] != b':' {
        return None;
    }
    let year = digits(&text[0..4])? as i32;
    let month = digits(&text[5..7])?;
    let day = digits(&text[8..10])?;
    let hour = digits(&text[11..13])?;
    let minute = digits(&text[14..16])?;
    let second = digits(&text[17..19])?;
    let fraction = &text[19..text.len() - 1];
    let millis = if fraction.is_empty() {
        0
    } else {
        let value = fraction.strip_prefix('.')?;
        if value.len() != 3 {
            return None;
        }
        digits(value)?
    };
    if !(min_year..=max_year).contains(&year)
        || day == 0
        || day > days_in_month(year, month)
        || hour > 23
        || minute > 59
        || second > 59
    {
        return None;
    }
    Some(ValidatedRequest {
        year,
        month,
        day,
        hour: f64::from(hour) + f64::from(minute) / 60.0 + (f64::from(second) + f64::from(millis) / 1000.0) / 3600.0,
        latitude_deg: f64::from(request.lat_micro) / 1e6,
        longitude_deg: f64::from(request.lng_micro) / 1e6,
    })
}

fn failure(status: &'static str) -> ChartResponseV1 {
    ChartResponseV1 { protocol_version: PROTOCOL_VERSION, status, provider: None, chart: None, solar_day:None, previous_new_moon_longitude_deg:None, fixed_stars:None }
}

/// Pure decision logic, separated from Tauri so it can be unit tested.
pub fn respond(provider: Option<&dyn EphemerisProvider>, request: &ChartRequestV1) -> ChartResponseV1 {
    let Some(valid) = validate(request) else {
        return failure("invalid_request");
    };
    let Some(provider) = provider else {
        return failure("provider_unavailable");
    };
    if !provider.covers(&valid) {
        return failure("out_of_range");
    }
    match provider.chart(&valid) {
        Ok(chart) => ChartResponseV1 {
            protocol_version: PROTOCOL_VERSION,
            status: "ok",
            provider: Some(provider.info()),
            chart: Some(chart),
            solar_day: if request.include_solar_events { provider.solar_day(&valid).ok().flatten() } else { None },
            previous_new_moon_longitude_deg: if request.include_previous_new_moon { provider.previous_new_moon_longitude(&valid).ok().flatten() } else { None },
            fixed_stars: if request.include_fixed_stars { provider.fixed_stars(&valid).ok().flatten() } else { None },
        },
        Err(ProviderError) => failure("calculation_failed"),
    }
}

#[cfg(feature = "virgostars-ephemeris")]
pub(crate) fn active_provider() -> Option<&'static dyn EphemerisProvider> {
    // No DE441 file, no provider: the interface then says the data are missing.
    crate::virgostars_provider::data_available().then_some(&crate::virgostars_provider::VirgoStarsEphemeris)
}

#[cfg(not(feature = "virgostars-ephemeris"))]
pub(crate) fn active_provider() -> Option<&'static dyn EphemerisProvider> {
    None
}

#[tauri::command]
pub fn calculate_chart(request: ChartRequestV1) -> ChartResponseV1 {
    respond(active_provider(), &request)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(utc_iso: &str) -> ChartRequestV1 {
        ChartRequestV1 {
            protocol_version: 1,
            utc_iso: utc_iso.to_string(),
            lat_micro: 44_697_805,
            lng_micro: 11_805_778,
            include_solar_events: false,
            include_previous_new_moon: false,
            include_fixed_stars: false,
        }
    }

    struct FixedProvider(Result<ChartSnapshotV1, ProviderError>);
    impl EphemerisProvider for FixedProvider {
        fn info(&self) -> ProviderInfoV1 {
            ProviderInfoV1 { id: "synthetic_test", engine_version: "0".to_string() }
        }
        fn chart(&self, _request: &ValidatedRequest) -> Result<ChartSnapshotV1, ProviderError> {
            self.0.clone()
        }
    }

    /// A provider whose range ends before the request; it must never be asked for a chart.
    struct ShortRange;
    impl EphemerisProvider for ShortRange {
        fn info(&self) -> ProviderInfoV1 {
            ProviderInfoV1 { id: "synthetic_short", engine_version: "0".to_string() }
        }
        fn covers(&self, request: &ValidatedRequest) -> bool {
            request.year <= 2020
        }
        fn chart(&self, _request: &ValidatedRequest) -> Result<ChartSnapshotV1, ProviderError> {
            panic!("a date beyond the provider's range must not reach it");
        }
    }

    #[test]
    fn test_a_date_beyond_the_provider_range_is_reported_as_out_of_range() {
        let response = respond(Some(&ShortRange), &request("2025-01-01T00:00:00Z"));
        assert_eq!(response.status, "out_of_range");
        assert!(response.chart.is_none() && response.provider.is_none());
        // Inside the range the provider is asked as usual (and here fails on purpose, not by panicking).
        struct Fails;
        impl EphemerisProvider for Fails {
            fn info(&self) -> ProviderInfoV1 {
                ProviderInfoV1 { id: "synthetic_fails", engine_version: "0".to_string() }
            }
            fn chart(&self, _request: &ValidatedRequest) -> Result<ChartSnapshotV1, ProviderError> {
                Err(ProviderError)
            }
        }
        assert_eq!(respond(Some(&Fails), &request("2000-01-01T00:00:00Z")).status, "calculation_failed");
        // An invalid date is still invalid, whatever the provider covers.
        assert_eq!(respond(Some(&ShortRange), &request("2034-01-01T00:00:00Z")).status, "invalid_request");
    }

    fn empty_chart() -> ChartSnapshotV1 {
        ChartSnapshotV1 {
            julian_day_ut: 2_451_545.0,
            house_angle_context: None,
            bodies: vec![],
            houses: vec![],
            unavailable_bodies: vec!["Chiron"],
            unavailable_house_systems: vec![],
        }
    }

    #[test]
    fn test_accepts_canonical_utc_with_and_without_milliseconds() {
        let plain = validate(&request("2001-02-03T04:05:06Z")).unwrap();
        assert_eq!((plain.year, plain.month, plain.day), (2001, 2, 3));
        assert!((plain.hour - (4.0 + 5.0 / 60.0 + 6.0 / 3600.0)).abs() < 1e-12);
        assert!((plain.latitude_deg - 44.697805).abs() < 1e-9);
        let millis = validate(&request("2001-02-03T04:05:06.500Z")).unwrap();
        assert!((millis.hour - plain.hour - 0.5 / 3600.0).abs() < 1e-12);
    }

    #[test]
    fn test_rejects_offsets_impossible_dates_and_loose_syntax() {
        for bad in [
            "2001-02-03T04:05:06+01:00",
            "2001-02-03 04:05:06Z",
            "2001-02-29T00:00:00Z",
            "2001-13-01T00:00:00Z",
            "2001-00-10T00:00:00Z",
            "2001-02-03T24:00:00Z",
            "2001-02-03T04:05:60Z",
            "2001-02-03T04:05:06.5Z",
            "2001-02-03T04:05:06.5000Z",
            "5001-01-01T00:00:00Z",
            "-001-12-31T23:59:59Z",
            "10000-01-01T00:00:00Z",
            "2001-02-03T04:05Z",
            "+001-02-03T04:05:06Z",
            "２００１-02-03T04:05:06Z",
            "",
        ] {
            assert!(validate(&request(bad)).is_none(), "accepted {bad:?}");
        }
        assert!(validate(&request("2000-02-29T00:00:00Z")).is_some());
        // The whole range, both edges, with Gregorian leap years.
        for good in ["1900-01-01T00:00:00Z", "1904-02-29T12:00:00Z", "1999-12-31T23:59:59Z", "2000-02-29T00:00:00Z", "2033-12-31T23:59:59.999Z"] {
            assert!(validate(&request(good)).is_some(), "rejected {good:?}");
        }
        // 1900 and 2033 are not leap years, 2000 and 2032 are; years outside 1900..2033 are refused.
        assert!(validate(&request("1900-02-29T00:00:00Z")).is_none());
        assert!(validate(&request("2033-02-29T00:00:00Z")).is_none());
        assert!(validate(&request("1899-12-31T23:59:59Z")).is_none());
        assert!(validate(&request("2034-01-01T00:00:00Z")).is_none());
        assert_eq!(validate(&request("1900-01-01T06:00:00Z")).map(|valid| (valid.year, valid.hour)), Some((1900, 6.0)));
    }

    #[test]
    fn test_rejects_wrong_protocol_and_out_of_range_coordinates() {
        let mut wrong = request("2001-02-03T04:05:06Z");
        wrong.protocol_version = 2;
        assert!(validate(&wrong).is_none());
        let mut north = request("2001-02-03T04:05:06Z");
        north.lat_micro = 90_000_001;
        assert!(validate(&north).is_none());
        let mut west = request("2001-02-03T04:05:06Z");
        west.lng_micro = -180_000_001;
        assert!(validate(&west).is_none());
        let mut minimum = request("2001-02-03T04:05:06Z");
        minimum.lat_micro = i32::MIN;
        assert!(validate(&minimum).is_none());
        minimum.lat_micro = 0;
        minimum.lng_micro = i32::MIN;
        assert!(validate(&minimum).is_none());
        let mut pole = request("2001-02-03T04:05:06Z");
        pole.lat_micro = -90_000_000;
        pole.lng_micro = 180_000_000;
        assert!(validate(&pole).is_some());
    }

    #[test]
    fn test_no_provider_is_reported_and_never_replaced_by_made_up_positions() {
        let response = respond(None, &request("2001-02-03T04:05:06Z"));
        assert_eq!(response.status, "provider_unavailable");
        assert!(response.provider.is_none() && response.chart.is_none());
    }

    #[test]
    fn test_invalid_input_is_rejected_before_reaching_a_provider() {
        let provider = FixedProvider(Ok(empty_chart()));
        let response = respond(Some(&provider), &request("not a date"));
        assert_eq!(response.status, "invalid_request");
        assert!(response.chart.is_none());
    }

    #[test]
    fn test_provider_failure_stays_opaque() {
        let provider = FixedProvider(Err(ProviderError));
        let response = respond(Some(&provider), &request("2001-02-03T04:05:06Z"));
        assert_eq!(response.status, "calculation_failed");
        assert!(response.provider.is_none() && response.chart.is_none());
    }

    #[test]
    fn test_serialized_keys_match_the_typescript_contract() {
        let provider = FixedProvider(Ok(ChartSnapshotV1 {
            bodies: vec![BodyPositionV1 {
                id: "Sun",
                longitude_deg: 1.0,
                latitude_deg: 2.0,
                distance_au: 3.0,
                longitude_speed: 4.0,
                latitude_speed: 5.0,
                distance_speed: 6.0,
                right_ascension_deg: 7.0,
                declination_deg: 8.0,
                ephemeris_source: "jpl",
            }],
            houses: vec![HouseSystemV1 {
                id: "egizia",
                cusps_deg: [0.0; 12],
                ascendant_deg: 15.0,
                mc_deg: 285.0,
                armc_deg: 286.0,
                vertex_deg: 200.0,
            }],
            ..empty_chart()
        }));
        let raw = serde_json::to_value(respond(Some(&provider), &request("2001-02-03T04:05:06Z"))).unwrap();
        assert_eq!(raw["protocolVersion"], 1);
        assert_eq!(raw["status"], "ok");
        assert_eq!(raw["provider"]["id"], "synthetic_test");
        assert_eq!(raw["provider"]["engineVersion"], "0");
        assert_eq!(raw["chart"]["julianDayUt"], 2_451_545.0);
        assert_eq!(raw["chart"]["unavailableBodies"][0], "Chiron");
        assert_eq!(raw["chart"]["unavailableHouseSystems"].as_array().unwrap().len(), 0);
        let body = &raw["chart"]["bodies"][0];
        for key in [
            "id", "longitudeDeg", "latitudeDeg", "distanceAu", "longitudeSpeed", "latitudeSpeed",
            "distanceSpeed", "rightAscensionDeg", "declinationDeg", "ephemerisSource",
        ] {
            assert!(!body[key].is_null(), "missing body key {key}");
        }
        let house = &raw["chart"]["houses"][0];
        for key in ["id", "cuspsDeg", "ascendantDeg", "mcDeg", "armcDeg", "vertexDeg"] {
            assert!(!house[key].is_null(), "missing house key {key}");
        }
        assert_eq!(house["cuspsDeg"].as_array().unwrap().len(), 12);
    }

    #[test]
    fn test_request_rejects_unknown_fields() {
        let extra = r#"{"protocolVersion":1,"utcIso":"2001-02-03T04:05:06Z","latMicro":0,"lngMicro":0,"ephePath":"x"}"#;
        assert!(serde_json::from_str::<ChartRequestV1>(extra).is_err());
        let exact = r#"{"protocolVersion":1,"utcIso":"2001-02-03T04:05:06Z","latMicro":0,"lngMicro":0}"#;
        assert!(serde_json::from_str::<ChartRequestV1>(exact).is_ok());
    }
}
