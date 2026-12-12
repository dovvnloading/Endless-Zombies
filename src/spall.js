import * as THREE from '../vendor/three.module.js';

// Low broken flakes of aggregate and splintered slats, batched once per
// surface. Using a separate stream keeps the authored spill pattern stable.
export function rubble(w,random){
  const groups=new Map();
  function add(x,y,z,width,height,length,material,tint,angle){
    if(!groups.has(material))groups.set(material,{position:[],uv:[],color:[]});
    const {position,uv,color}=groups.get(material);
    const c=Math.cos(angle),s=Math.sin(angle),wood=material===w.mat.wood;
    const points=[];
    for(let i=0;i<4;i++){
      const dx=(i<2?-1:1)*width*(.31+random()*.19);
      const dz=(i===0||i===3?-1:1)*length*(.32+random()*.18);
      const k=wood?.87+random()*.13:.39+random()*.55;
      const lift=wood?.74+random()*.26:.1+random()*.8;
      points.push([dx,0,dz],[dx*k,height*lift,dz*k]);
    }
    function triangle(a,b,d){
      for(const index of [a,b,d]){
        const [u,h,v]=points[index];
        position.push(x+u*c+v*s,y+h,z+v*c-u*s);
        uv.push(x+u*1.43,z+(v+h)*.87);
        const shade=tint*(h?1:.57);
        color.push(shade,shade,shade);
      }
    }
    for(let i=0;i<8;i+=2){
      const next=(i+2)%8;
      triangle(i,next,next+1);
      triangle(i,next+1,i+1);
    }
    triangle(1,3,5);triangle(5,7,1);
  }
  function finish(){
    for(const [original,data] of groups){
      const shape=new THREE.BufferGeometry();
      for(const [name,array] of Object.entries(data))
        shape.setAttribute(name,new THREE.Float32BufferAttribute(array,name==='uv'?2:3));
      shape.computeVertexNormals();
      const material=(original===w.mat.wood?w.receiving.timber:original).clone();
      material.vertexColors=true;
      w._mesh(shape,material,0,0,0).castShadow=false;
    }
  }
  return {add,finish};
}
