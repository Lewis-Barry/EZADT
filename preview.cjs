const http=require('node:http')
const {extname}=require('node:path')
const siteFiles=require('./packaging/site.cjs')
const types={
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.png':'image/png', '.jpg':'image/jpeg',
  '.svg':'image/svg+xml', '.xml':'application/xml', '.txt':'text/plain; charset=utf-8'
}

function preview(){
  const files=siteFiles()
  return http.createServer((req,res)=>{
    const [path,query]=req.url.split(/\?(.*)/)
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return}
    // Keep bookmarks to the old local wizard preview working.
    if(path==='/EZADT'||path==='/EZADT/'||path==='/EZADT/index.html'){
      res.writeHead(302,{Location:'/packager/'})
      return res.end()
    }
    if(files.has(path+'/index.html')){
      res.writeHead(301,{Location:path+'/'+(query?'?'+query:'')})
      return res.end()
    }
    const file=path.endsWith('/')?path+'index.html':path
    const body=files.get(file)
    if(!body){
      res.writeHead(404,{'Content-Type':types['.html'],'Cache-Control':'no-store'})
      return res.end(files.get('/404.html'))
    }
    res.writeHead(200,{'Content-Type':types[extname(file)],'Cache-Control':'no-store','Content-Length':body.length})
    res.end(body)
  })
}
module.exports=preview
if(require.main===module){
  const server=preview()
  server.on('error',error=>{
    if(error.code!=='EADDRINUSE'||process.argv[2])throw error
    server.listen(0,'127.0.0.1')
  })
  server.on('listening',()=>console.log('http://127.0.0.1:'+server.address().port+'/'))
  server.listen(Number(process.argv[2]??4173),'127.0.0.1')
}
