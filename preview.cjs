const http=require('node:http'),fs=require('node:fs')
const file=__dirname+'/Intune-Mockup.html'
http.createServer((req,res)=>{
  if(!['GET','HEAD'].includes(req.method)||!['/','/Intune-Mockup.html'].includes(req.url)){res.writeHead(404);res.end();return}
  fs.readFile(file,(err,html)=>{
    if(err){res.writeHead(503);res.end();return}
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Length':html.length})
    res.end(html)
  })
}).listen(4173,'127.0.0.1',()=>console.log('http://127.0.0.1:4173'))
