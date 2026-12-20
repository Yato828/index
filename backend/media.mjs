import {createHash} from 'node:crypto'
const bad=(code,message)=>Object.assign(Error(message),{code})
const imageTypes={
 'image/png':buf=>buf.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')),
 'image/jpeg':buf=>buf[0]===255&&buf[1]===216&&buf[2]===255,
 'image/webp':buf=>buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP'
}
export function mediaStore(db,origin){
  db.exec('CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL, created INTEGER NOT NULL) STRICT')
  const read=db.prepare('SELECT type,data FROM media WHERE id=?')
  const put=db.prepare('INSERT OR IGNORE INTO media VALUES(?,?,?,?)')
  const used=db.prepare('SELECT sum(length(data)) AS bytes FROM media WHERE created>?')
  const url=id=>origin+'/api/media/'+id
  function store(data,type){
    const id=createHash('sha256').update(data).digest('hex')
    put.run(id,type,data,Date.now())
    return url(id)
  }
  function get(id,res){
    const row=read.get(id)
    if(!row)throw bad(404,'Unknown asset')
    res.writeHead(200,{'Content-Type':row.type,'Content-Length':row.data.length,
      'Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; sandbox",'Access-Control-Allow-Origin':'*'})
    res.end(row.data)
  }
  async function upload(req){
    if(!origin)throw bad(503,'Public origin required')
    if(!req.headers['content-type']?.startsWith('multipart/form-data;'))throw bad(415,'Expected form data')
    let length=0
    const parts=[]
    for await(const chunk of req){
      if((length+=chunk.length)>2100000)throw bad(413,'Logo too large')
      parts.push(chunk)
    }
    const form=await new Response(Buffer.concat(parts),{headers:{'Content-Type':req.headers['content-type']}}).formData()
    const file=form.get('image')
    const text=k=>String(form.get(k)||'').trim()
    const name=text('name'),symbol=text('symbol'),description=text('description')
    if(!name||Buffer.byteLength(name)>32||!/^[A-Z0-9]{1,13}$/.test(symbol)||description.length>500)throw bad(400,'Invalid metadata')
    if(!file||!Object.hasOwn(imageTypes,file.type)||!file.size||file.size>2000000)throw bad(400,'Invalid image')
    const image=Buffer.from(await file.arrayBuffer())
    if(!imageTypes[file.type](image))throw bad(400,'Invalid image format')
    const body={name,symbol,description,showName:true}
    for(const k of ['website','twitter','telegram']){
      const v=text(k)
      if(!v)continue
      if(v.length>300||!URL.canParse(v)||new URL(v).protocol!=='https:')throw bad(400,'Invalid social URL')
      body[k]=v
    }
    if(used.get(Date.now()-86400000).bytes+image.length>Number(process.env.MEMAQ_DAILY_MEDIA_BYTES||100000000))
      throw bad(429,'Upload quota reached. Use an existing metadata URI.')
    body.image=store(image,file.type)
    const uri=store(Buffer.from(JSON.stringify(body)),'application/json')
    return {uri}
  }
  function icon(uri){
    if(!origin||!uri?.startsWith(url('')))return
    const row=read.get(uri.slice(url('').length))
    if(row?.type!=='application/json')return
    return JSON.parse(Buffer.from(row.data).toString()).image
  }
  return {upload,get,icon}
}
