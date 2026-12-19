/** Témoin synthétique Fadi : coque de siège étirée, sans actif tiers. glTF 2.0, Y haut, deux matières. */
export function coqueF15R(n=48,h=24,repetee=true){
  if(n%4||h%2||n<8||h<4)throw new RangeError("Subdivision paire requise");
  const positions=[],demi=[[],[]],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  function point(p){
    for(let i=0;i<3;i++){p[i]=Math.fround(p[i]);min[i]=Math.min(min[i],p[i]);max[i]=Math.max(max[i],p[i]);}
    positions.push(...p);return positions.length/3-1;
  }
  const haut=point([0,1.4,0]),rang=[];
  for(let j=1;j<h;j++){
    const phi=Math.PI*j/h;
    rang.push(Array.from({length:n},(_,i)=>{const theta=2*Math.PI*i/n;
      return point([0.9*Math.sin(phi)*Math.cos(theta),0.7+0.7*Math.cos(phi),0.55*Math.sin(phi)*Math.sin(theta)]);
    }));
  }
  const bas=point([0,0,0]);
  for(let i=0;i<n;i++){
    const k=(i+1)%n;
    demi[0].push(haut,rang[0][i],rang[0][k]);
    for(let j=0;j<rang.length-1;j++){
      demi[j+1<h/2?0:1].push(rang[j][i],rang[j+1][i],rang[j][k],rang[j][k],rang[j+1][i],rang[j+1][k]);
    }
    demi[1].push(bas,rang.at(-1)[k],rang.at(-1)[i]);
  }
  // Écriture explicite little-endian ; les nombres des bornes tiennent compte de la conversion float32.
  const p=Buffer.alloc(positions.length*4);positions.forEach((x,i)=>p.writeFloatLE(x,4*i));
  const indices=demi.map(d=>{const b=Buffer.alloc(d.length*4);d.forEach((x,i)=>b.writeUInt32LE(x,4*i));return b;});
  const bin=Buffer.concat([p,...indices]);
  const j={
    asset:{version:"2.0",generator:"Fadi F15.R : géométrie synthétique"},scene:0,
    scenes:[{nodes:repetee?[0,1]:[0]}],nodes:[{mesh:0,name:"Coque A"},...(repetee?[{mesh:0,translation:[3,0,0],name:"Coque B"}]:[])],
    meshes:[{name:"Coque manufacturée",primitives:demi.map((_,i)=>({attributes:{POSITION:0},indices:i+1,material:i,mode:4}))}],
    materials:[{name:"Tissu",pbrMetallicRoughness:{baseColorFactor:[0.1,0.3,0.65,1]}},
      {name:"Coque",pbrMetallicRoughness:{baseColorFactor:[0.7,0.38,0.13,1]}}],
    buffers:[{byteLength:bin.length}],
    bufferViews:[{buffer:0,byteOffset:0,byteLength:p.length,target:34962},...indices.map((b,i)=>({buffer:0,byteOffset:p.length+(i?indices[0].length:0),byteLength:b.length,target:34963}))],
    accessors:[{bufferView:0,componentType:5126,type:"VEC3",count:positions.length/3,min,max},
      ...demi.map((x,i)=>({bufferView:i+1,componentType:5125,type:"SCALAR",count:x.length}))],
  };
  const json=Buffer.from(JSON.stringify(j)), j4=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
  const entete=Buffer.alloc(20);entete.writeUInt32LE(0x46546c67);entete.writeUInt32LE(2,4);entete.writeUInt32LE(28+j4.length+bin.length,8);
  entete.writeUInt32LE(j4.length,12);entete.writeUInt32LE(0x4e4f534a,16);
  const bh=Buffer.alloc(8);bh.writeUInt32LE(bin.length);bh.writeUInt32LE(0x004e4942,4);
  return {buffer:Buffer.concat([entete,j4,bh,bin]),triangles:demi.reduce((n,d)=>n+d.length/3,0),min,max};
}
