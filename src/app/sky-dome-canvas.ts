import * as THREE from 'three';
import {skyCameraFrame,skyFisheyeWorldRay,skyScreenPoint} from './sky-dome-projection';

/**
 * Draw the same Three scene on a 2D canvas when WKWebView cannot keep a GL
 * context. All directions, textures, grid curves and hit targets still come
 * from the interactive sky. No alternate catalogue or sky model is used.
 */
export function paintSkyCanvas(
  canvas:HTMLCanvasElement,scene:THREE.Scene,camera:THREE.PerspectiveCamera,
  yaw:number,pitch:number,ground:boolean,
):void {
  const ctx=canvas.getContext('2d'),frame=skyCameraFrame(yaw,pitch);
  if(!ctx||!frame)throw Error('Missing canvas or camera');
  const w=canvas.clientWidth||canvas.width,h=canvas.clientHeight||canvas.height;
  const {aspect,fov}=camera;
  const zoom=h/(2*(fov<85?Math.tan(fov*Math.PI/360):fov*Math.PI/360));
  ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  ctx.clearRect(0,0,w,h);
  ctx.globalAlpha=1;
  if(ground){
    // Sample the lower hemisphere with the same inverse lens used by picking.
    // Fill contiguous runs to bound work even on large Retina displays.
    ctx.fillStyle='#172536';
    const step=Math.max(2,Math.ceil(h/300));
    for(let y=0;y<h;y+=step){
      let start=-1;
      for(let x=0;x<w;x+=step){
        const ray=skyFisheyeWorldRay((2*x+step)/w-1,1-(2*y+step)/h,aspect,fov,frame);
        if(ray&&ray.y<0){if(start<0)start=x;}
        else if(start>=0){ctx.fillRect(start,y,x-start,step);start=-1;}
      }
      if(start>=0)ctx.fillRect(start,y,w-start,step);
    }
  }
  const project=(point:THREE.Vector3)=>{
    if(ground&&point.y<-.00001)return null;
    const p=skyScreenPoint(point,aspect,fov,frame);
    return p?{x:(p.x+1)*w/2,y:(1-p.y)*h/2}:null;
  };
  const point=new THREE.Vector3();
  scene.updateMatrixWorld(true);
  scene.traverseVisible(obj=>{
    if(obj instanceof THREE.Line || obj instanceof THREE.Points){
      const positions=obj.geometry.getAttribute('position');
      const mat=obj.material;
      if(!positions||Array.isArray(mat))return;
      ctx.globalAlpha=mat.opacity;
      if(obj instanceof THREE.Points){
        const dots=mat as THREE.PointsMaterial;
        const image=dots.map?.image as HTMLCanvasElement|undefined;
        const size=dots.size;
        ctx.fillStyle=dots.color.getStyle();
        for(let i=0;i<positions.count;i++){
          const p=project(point.fromBufferAttribute(positions,i).applyMatrix4(obj.matrixWorld));
          if(!p)continue;
          if(image)ctx.drawImage(image,p.x-size/2,p.y-size/2,size,size);
          else ctx.fillRect(p.x-1,p.y-1,2,2);
        }
      }else{
        ctx.strokeStyle=(mat as THREE.LineBasicMaterial).color.getStyle();
        ctx.setLineDash(mat instanceof THREE.LineDashedMaterial?[5,4]:[]);
        ctx.beginPath();
        let last:{x:number;y:number}|null=null;
        for(let i=0;i<positions.count;i++){
          const p=project(point.fromBufferAttribute(positions,i).applyMatrix4(obj.matrixWorld));
          if(p){
            // Avoid joining across the antipodal seam of the spherical lens.
            if(last&&Math.hypot(last.x-p.x,last.y-p.y)<h*.35)ctx.lineTo(p.x,p.y);
            else ctx.moveTo(p.x,p.y);
          }
          last=p;
        }
        ctx.stroke();
      }
      return;
    }
    if(!(obj instanceof THREE.Mesh))return;
    const world=point.setFromMatrixPosition(obj.matrixWorld);
    const distance=world.length();
    if(distance<1)return;
    const p=project(world);
    if(!p)return;
    const scale=zoom/distance;
    const mat=obj.material as THREE.MeshBasicMaterial;
    ctx.globalAlpha=mat.opacity;
    if(obj.geometry instanceof THREE.PlaneGeometry){
      const image=mat.map?.image as HTMLImageElement|HTMLCanvasElement|undefined;
      if(!image||!image.width)return;
      const {width,height}=obj.geometry.parameters;
      const size=Math.max(scale,9/Math.max(width,height));
      ctx.drawImage(image,p.x-width*size/2,p.y-height*size/2,width*size,height*size);
    }else if(obj.geometry instanceof THREE.SphereGeometry){
      ctx.fillStyle=mat.color?.getStyle()??'#ebe7d5';
      ctx.beginPath();
      ctx.arc(p.x,p.y,Math.max(1,obj.geometry.parameters.radius*scale),0,2*Math.PI);
      ctx.fill();
    }
  });
  ctx.globalAlpha=1;
}
