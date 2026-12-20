const http=require('node:http'),fs=require('node:fs')
const routes=new Map([['/','index.html'],['/index.html','index.html'],['/Intune-Mockup.html','index.html'],
  ['/packager.html','packager.html']])
http.createServer((req,res)=>{
  const file=routes.get(req.url.split('?')[0])
  if(!['GET','HEAD'].includes(req.method)||!file){res.writeHead(404);res.end();return}
  fs.readFile(__dirname+'/docs/'+file,(err,body)=>{
    if(err){res.writeHead(503);res.end('Run node packaging/build.mjs first.');return}
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Length':body.length})
    res.end(body)
  })
}).listen(4173,'127.0.0.1',()=>console.log('http://127.0.0.1:4173'))
