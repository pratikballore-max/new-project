const express=require('express'),{Pool}=require('pg'),multer=require('multer'),crypto=require('crypto'),path=require('path'),fs=require('fs');
const app=express(),PW=process.env.ADMIN_PASSWORD||'admin123',SEC=process.env.SECRET||PW+'-pps';
const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.PGSSL=='off'?false:{rejectUnauthorized:false}});
const q=(s,p)=>pool.query(s,p),sign=s=>crypto.createHmac('sha256',SEC).update(s).digest('hex'),rid=()=>crypto.randomBytes(6).toString('hex');
const COLL=['customers','shoots','albums','payments','enq','exp','staff','settings'];
const UP=process.env.UPLOAD_DIR||path.join(__dirname,'uploads');fs.mkdirSync(UP,{recursive:true});
const SCHEMA=`
CREATE TABLE IF NOT EXISTS records(coll text NOT NULL,id text NOT NULL,data jsonb NOT NULL,created timestamptz DEFAULT now(),PRIMARY KEY(coll,id));
CREATE TABLE IF NOT EXISTS photos(id text PRIMARY KEY,shoot_id text NOT NULL,file text NOT NULL,name text,created timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS photos_shoot ON photos(shoot_id);`;
app.use(express.json({limit:'1mb'}));
app.use(express.static(path.join(__dirname,'public')));
app.use('/files',express.static(UP));
app.param('id',(req,res,next,v)=>/^[\w-]+$/.test(v)?next():res.sendStatus(400));
const auth=(req,res,next)=>{const[e,s]=(req.get('authorization')||'').replace('Bearer ','').split('.');if(s&&+e>Date.now()&&s===sign(e))return next();res.status(401).json({error:'login'})};
const page=f=>(req,res)=>res.sendFile(path.join(__dirname,'public',f));
const studio=async()=>{const r=(await q(`select data->>'name' n from records where coll='settings' and id='studio'`)).rows[0];return r?r.n:'Pratik Photo Studio'};

// ---------- public routes (customers) ----------
app.get('/join',page('join.html'));
app.get('/g/:t',page('g.html'));
app.get('/api/studio',async(req,res)=>res.json({name:await studio()}));
app.post('/api/join',async(req,res)=>{
  const b=req.body||{},s=v=>String(v||'').slice(0,200),dg=v=>String(v||'').replace(/\D/g,'').slice(-10);
  const name=s(b.name).trim(),phone=dg(b.phone);
  if(!name||phone.length<10)return res.status(400).json({error:'Please enter your name and a 10 digit mobile number.'});
  const old=(await q(`select id from records where coll='customers' and data->>'phone'=$1`,[phone])).rows[0],cid=old?old.id:rid();
  if(!old)await q(`insert into records(coll,id,data) values('customers',$1,$2)`,[cid,{name,phone,wa:dg(b.wa),email:s(b.email),addr:s(b.addr),dob:s(b.dob)}]);
  const no=(await q(`select coalesce(max((data->>'no')::int),0)+1 n from records where coll='shoots'`)).rows[0].n;
  await q(`insert into records(coll,id,data) values('shoots',$1,$2)`,[rid(),{no,cust:cid,event:s(b.event)||'Event',date:s(b.date),loc:s(b.loc),ph:'',want:+b.want||0,price:0,adv:0,status:'Booked',note:s(b.note),src:'QR',token:rid()+rid()}]);
  res.json({ok:1});
});
app.get('/api/g/:token',async(req,res)=>{
  const s=(await q(`select id,data from records where coll='shoots' and data->>'token'=$1`,[req.params.token])).rows[0];
  if(!s)return res.sendStatus(404);
  const p=(await q('select file,name from photos where shoot_id=$1 order by created',[s.id])).rows;
  const c=(await q(`select data->>'name' n from records where coll='customers' and id=$1`,[s.data.cust])).rows[0];
  res.json({studio:await studio(),customer:c?c.n:'',event:s.data.event,photos:p.map(x=>({url:'/files/'+x.file,name:x.name}))});
});

// ---------- staff routes (login needed) ----------
app.post('/api/login',async(req,res)=>{
  if((req.body||{}).password!==PW){await new Promise(r=>setTimeout(r,600));return res.status(401).json({error:'Wrong password'})}
  const e=String(Date.now()+30*864e5);res.json({token:e+'.'+sign(e)});
});
app.get('/api/all',auth,async(req,res)=>{
  const r=await q('select coll,id,data from records order by created'),n=await q('select shoot_id,count(*)::int c from photos group by 1');
  const cnt=Object.fromEntries(n.rows.map(x=>[x.shoot_id,x.c])),out={};COLL.forEach(c=>out[c]=[]);
  r.rows.forEach(x=>{const d={...x.data,id:x.id};if(x.coll=='shoots')d.n=cnt[x.id]||0;out[x.coll].push(d)});
  res.json({...out,name:await studio()});
});
app.put('/api/:c/:id',auth,async(req,res)=>{
  const{c,id}=req.params;if(!COLL.includes(c))return res.sendStatus(404);
  const d={...req.body};delete d.id;delete d.n;
  if(c=='shoots'){const o=(await q('select data from records where coll=$1 and id=$2',[c,id])).rows[0];d.token=(o&&o.data.token)||rid()+rid()}
  await q('insert into records(coll,id,data) values($1,$2,$3) on conflict(coll,id) do update set data=$3',[c,id,d]);
  res.json({ok:1});
});
app.delete('/api/:c/:id',auth,async(req,res)=>{
  const{c,id}=req.params;if(!COLL.includes(c))return res.sendStatus(404);
  await q('delete from records where coll=$1 and id=$2',[c,id]);
  if(c=='shoots'){await q('delete from photos where shoot_id=$1',[id]);fs.rmSync(path.join(UP,id),{recursive:true,force:true})}
  res.json({ok:1});
});
const upl=multer({storage:multer.diskStorage({
  destination:(req,f,cb)=>{const d=path.join(UP,req.params.id);fs.mkdirSync(d,{recursive:true});cb(null,d)},
  filename:(req,f,cb)=>cb(null,rid()+path.extname(f.originalname).toLowerCase().replace(/[^.\w]/g,''))}),
  limits:{fileSize:30e6},fileFilter:(req,f,cb)=>cb(null,/^image\//.test(f.mimetype))});
app.post('/api/shoots/:id/photos',auth,upl.array('photos',100),async(req,res)=>{
  for(const f of req.files)await q('insert into photos(id,shoot_id,file,name) values($1,$2,$3,$4)',[rid(),req.params.id,req.params.id+'/'+f.filename,f.originalname]);
  res.json({added:req.files.length});
});

q(SCHEMA).then(()=>app.listen(process.env.PORT||3000,()=>console.log('Pratik Photo Studio is running'))).catch(e=>{console.error('Database error:',e.message);process.exit(1)});
