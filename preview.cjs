const http=require('node:http')
const fs=require('node:fs')
const project='/PSADT-Web/'
const routes=new Map([['','index.html'],['index.html','index.html'],['Intune-Mockup.html','index.html'],
  ['packager.html','packager.html']])

function preview(){
  return http.createServer((req,res)=>{
    const path=req.url.split('?')[0]
    if(path===project.slice(0,-1)){
      res.writeHead(301,{Location:project})
      return res.end()
    }
    const file=routes.get(path.slice(path.startsWith(project)?project.length:1))
    if(!['GET','HEAD'].includes(req.method)||!file){res.writeHead(404);res.end();return}
    fs.readFile(__dirname+'/docs/'+file,(err,body)=>{
      if(err){res.writeHead(503);res.end('Run node packaging/build.mjs first.');return}
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Length':body.length})
      res.end(body)
    })
  })
}
module.exports=preview
if(require.main===module){
  const server=preview()
  server.on('error',error=>{
    if(error.code!=='EADDRINUSE'||process.argv[2])throw error
    server.listen(0,'127.0.0.1')
  })
  server.on('listening',()=>console.log('http://127.0.0.1:'+server.address().port+project))
  server.listen(Number(process.argv[2]??4173),'127.0.0.1')
}
