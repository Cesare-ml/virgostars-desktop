# VirgoStars Desktop offline star data

The public Mac build includes a visual subset of the ESA Hipparcos mission
catalogue. Credit F. van Leeuwen, *Hipparcos, the New Reduction of the Raw Data*,
Springer, 2007 and the [CDS I/311 catalogue](https://cdsarc.cds.unistra.fr/viz-bin/ReadMe/I/311?format=html&tex=true).
The [project redistribution record](https://github.com/Cesare-ml/VirgoStars-Ephemeris/blob/64a700ac66f625c8079f0c71712123e37bff5085/docs/IAU_HIP2_BUNDLED_CATALOG_2026-11-28.md)
records the maintainer's authorization for Hipparcos data.

Proper names and HIP associations come from the International Astronomical
Union, [IAU Catalog of Star Names, 2022](https://iauarchive.eso.org/public/themes/naming_stars/),
via the [attributed VirgoStars Ephemeris name index](https://github.com/Cesare-ml/VirgoStars-Ephemeris/tree/64a700ac66f625c8079f0c71712123e37bff5085/bindings/planetary-python/python/virgostars_planetary/data).
See the [IAU attribution policy](https://www.iau.org/IAU/Iau/Copyright.aspx).
The data retain their separate terms. The Desktop source license applies to the code.

The selection includes 971 sources with positive parallax and formal
uncertainty, either with Hipparcos magnitude Hp at most 4.5 or with an IAU
name in the index. 410 have names. The remaining labels use the HIP number.
The numerical identifiers refer to Hipparcos and have no corresponding
VirgoStars website link in this dataset. Coordinates are ICRS at J1991.25,
converted from radians to degrees. Proper motions and parallax retain the
catalogue units of mas/year and mas. Hp differs from visual V magnitude.
The display uses only linear motion and assumes zero radial velocity.
All results are marked approximate, including multiple and accelerating
systems for which the source can represent a photocentre. This selection
is broader than the strict astrometric subset in the Ephemeris package.

To reproduce the derived file, supply the original uncompressed CDS
`hip2.dat` and the linked `iau_hip2.json`. Both inputs are SHA-256 pinned.

```sh
node scripts/mac/export-hipparcos.mjs hip2.dat iau_hip2.json new-bright-stars.json
```
