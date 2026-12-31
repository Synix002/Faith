const fs=require('fs')
const path=require('path')
const hosted=!!process.env.RENDER_EXTERNAL_URL
if(process.env.RENDER && !hosted)throw Error('Missing RENDER_EXTERNAL_URL')
const port=Number(process.env.PORT||3002)
const url=new URL(hosted?process.env.RENDER_EXTERNAL_URL:'http://127.0.0.1:'+port)
if(hosted&&url.protocol!=='https:')throw Error('Expected HTTPS')
const folder=process.env.ITGEL_DATA_DIR||path.join(__dirname,'runtime')
if(hosted&&process.env.GOOGLE_CLIENT_ID&&!process.env.ITGEL_DATA_DIR)throw Error('Configure a persistent disk before enabling registration')
fs.mkdirSync(folder,{recursive:true})
module.exports={port,host:url.host,origin:url.origin,bind:hosted?'0.0.0.0':'127.0.0.1',dbPath:path.join(folder,'private.sqlite'),uploads:path.join(folder,'uploads'),cookie:hosted?'; Secure':''}
