const http=require('node:http')
const fs=require('node:fs')
const {execFileSync}=require('node:child_process')
const project='/EZADT/'
const routes=new Map([['','index.html'],['index.html','index.html']])

function preview(rebuild=false){
  return http.createServer((req,res)=>{
    const path=req.url.split('?')[0]
    if(path===project.slice(0,-1)){
      res.writeHead(301,{Location:project})
      return res.end()
    }
    const file=routes.get(path.slice(path.startsWith(project)?project.length:1))
    if(!['GET','HEAD'].includes(req.method)||!file){res.writeHead(404);res.end();return}
    if(rebuild)try{
      execFileSync(process.execPath,[__dirname+'/packaging/build.mjs'],{stdio:'pipe'})
    }catch(error){
      const message=String(error.stderr||error)
      console.error(message)
      res.writeHead(500,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'})
      return res.end(message)
    }
    fs.readFile(__dirname+'/docs/'+file,(err,body)=>{
      if(err){res.writeHead(503);res.end('Run node packaging/build.mjs first.');return}
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Length':body.length})
      res.end(body)
    })
  })
}
module.exports=preview
if(require.main===module){
  const port=process.argv[2]??process.env.PORT
  const server=preview(true)
  server.on('error',error=>{
    if(error.code!=='EADDRINUSE'||port)throw error
    server.listen(0,'127.0.0.1')
  })
  server.on('listening',()=>console.log('http://127.0.0.1:'+server.address().port+project))
  server.listen(Number(port??4173),'127.0.0.1')
}
