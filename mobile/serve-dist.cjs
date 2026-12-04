const h=require('http'),f=require('fs'),p=require('path');
const root=p.join(process.cwd(),'dist');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.ico':'image/x-icon','.ttf':'font/ttf','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml','.map':'application/json'};
h.createServer((q,r)=>{
  let n=decodeURIComponent(q.url.split('?')[0]);
  if(n==='/')n='/index.html';
  let fp=p.join(root,n);
  if(!f.existsSync(fp)||f.statSync(fp).isDirectory())fp=p.join(root,'index.html');
  try{const d=f.readFileSync(fp);r.setHeader('Content-Type',types[p.extname(fp)]||'application/octet-stream');r.end(d);}
  catch(e){r.statusCode=404;r.end('nf')}
}).listen(8083,'0.0.0.0',()=>console.log('web app on 8083'));
