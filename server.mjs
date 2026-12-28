import http from 'node:http';
import { stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
const root = process.cwd();
const port = Number(process.env.PORT || 5173);
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml',
  '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.json':'application/json',
  '.mp3':'audio/mpeg','.m4a':'audio/mp4','.ogg':'audio/ogg','.opus':'audio/ogg','.wav':'audio/wav','.webm':'audio/webm'};
http.createServer(async (req, res) => {
  try {
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const path=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!path.startsWith(root+sep)){res.writeHead(403);return res.end();}
    const info=await stat(path);
    if(!info.isFile()){res.writeHead(404);return res.end('未找到页面');}
    const headers={'Content-Type':MIME[extname(path)]||'application/octet-stream','Cache-Control':'no-store','Accept-Ranges':'bytes'};
    let start=0,end=info.size-1,status=200;
    // HTML audio and Safari use byte ranges to buffer and loop without fetching
    // an entire track again. Stream from disk rather than buffering the MP3.
    if(req.headers.range){
      const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if(!match||(!match[1]&&!match[2])){res.writeHead(416,{...headers,'Content-Range':`bytes */${info.size}`});return res.end();}
      if(!match[1]){start=Math.max(0,info.size-Number(match[2]));}
      else{start=Number(match[1]);if(match[2])end=Math.min(end,Number(match[2]));}
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=info.size){
        res.writeHead(416,{...headers,'Content-Range':`bytes */${info.size}`});return res.end();
      }
      status=206;headers['Content-Range']=`bytes ${start}-${end}/${info.size}`;
    }
    headers['Content-Length']=Math.max(0,end-start+1);
    res.writeHead(status,headers);
    if(req.method==='HEAD'||!info.size)return res.end();
    const stream=createReadStream(path,{start,end});
    stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
  } catch {if(!res.headersSent)res.writeHead(404);res.end('未找到页面');}
}).listen(port,'0.0.0.0',()=>console.log(`YesterStellar: http://localhost:${port}`));
