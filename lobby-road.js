// The road's cut edge stays pinned to the pavement; only its near end gains depth.
export function createRoadParallax(image) {
  const width=image.naturalWidth, height=image.naturalHeight;
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;canvas.className='lobby-road';
  const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:false,antialias:false,depth:false});
  if (!gl) return null;
  try {
    const compile=(type,source)=>{
      const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error('Road shader unavailable');
      return shader;
    };
    const program=gl.createProgram();
    gl.attachShader(program,compile(gl.VERTEX_SHADER,`
      attribute vec3 point;
      uniform vec2 shift;
      varying vec2 uv;
      void main(){
        uv=point.xy;
        vec2 position=vec2(point.x*2.0-1.0,1.0-point.y*2.0);
        gl_Position=vec4(position+shift*point.z,0.0,1.0);
      }
    `));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,`
      precision mediump float;
      uniform sampler2D art;
      varying vec2 uv;
      void main(){gl_FragColor=texture2D(art,uv);}
    `));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error('Road shader unavailable');
    gl.useProgram(program);
    const mask=document.createElement('canvas');mask.width=width;mask.height=height;
    const ctx=mask.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
    const pixels=ctx.getImageData(0,0,width,height).data;
    const columns=96, rows=10, points=[];
    for (let col=0;col<=columns;col++) {
      const x=Math.min(width-1,Math.round(col*width/columns));
      let edge=height;
      for (let y=0;y<height;y++) if (pixels[(y*width+x)*4+3]>8) {edge=y;break;}
      edge=Math.max(0,edge-8);
      const column=[[col/columns,0,0]];
      for (let row=0;row<=rows;row++) {
        const t=row/rows;
        // A small fixed band protects antialiased edges as well as opaque pixels.
        const weight=t*t*(3-2*t);
        column.push([col/columns,(edge+(height-edge)*t)/height,weight]);
      }
      points.push(column);
    }
    const vertices=[];
    for (let col=0;col<columns;col++) for(let row=0;row<=rows;row++) {
      const a=points[col][row],b=points[col+1][row],c=points[col][row+1],d=points[col+1][row+1];
      vertices.push(...a,...b,...c,...b,...d,...c);
    }
    const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
    const point=gl.getAttribLocation(program,'point');gl.enableVertexAttribArray(point);gl.vertexAttribPointer(point,3,gl.FLOAT,false,0,0);
    const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    const shift=gl.getUniformLocation(program,'shift');
    let lastX, lastY, lastScale;
    function render(x,y) {
      const scale=Math.max(canvas.clientWidth/width,canvas.clientHeight/height);
      if (!scale || (x===lastX && y===lastY && scale===lastScale)) return;
      lastX=x;lastY=y;lastScale=scale;
      gl.uniform2f(shift,x/scale/width*2,-y/scale/height*2);
      gl.clear(gl.COLOR_BUFFER_BIT);gl.drawArrays(gl.TRIANGLES,0,vertices.length/3);
    }
    canvas.addEventListener('webglcontextlost',event=>{
      event.preventDefault();canvas.replaceWith(image);
    },{once:true});
    image.replaceWith(canvas);render(0,0);
    return render;
  } catch {gl.getExtension('WEBGL_lose_context')?.loseContext();return null;}
}
