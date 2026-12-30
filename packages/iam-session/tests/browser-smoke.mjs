import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {resolve,extname,sep} from 'node:path'
import {chromium} from 'playwright'
const browser=await chromium.launch({executablePath:process.env.ARAMA_TEST_BROWSER_BINARY||undefined,headless:true,args:['--disable-background-networking']})
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
try{
  const clinicDir=process.env.ARAMA_TEST_CLINIC_WEB_DIR?resolve(process.env.ARAMA_TEST_CLINIC_WEB_DIR):undefined
  for(const [app,role,other] of [['patient','P','T'],['therapist','T','G'],...(clinicDir?[['clinic','R','G']]:[])]){
    const clinic=app==='clinic'
    const html=await readFile(clinic?resolve(clinicDir,'index.html'):new URL('../../../apps/'+app+'/dist/Arama'+(app==='patient'?'-Patient':'')+'.html',import.meta.url),'utf8')
    const ctx=await browser.newContext({serviceWorkers:'block'})
    const page=await ctx.newPage();let logged=false,requests=0,mutations=0
    const site={id:id(5),revision:'1',name:'Synthetic site',timezone:'Asia/Tehran',locationType:'physical'}
    const service={id:id(6),name:'Synthetic service',modality:'in_person',durationsMinutes:[45]}
    const practitioner={id:id(7),displayName:'Synthetic practitioner',profession:'occupational_therapy',specialties:[],revision:'1'}
    const appointment={id:id(8),revision:'2',site,service,practitioner,recordId:id(9),startsAt:'2027-01-03T09:00:00+03:30',endsAt:'2027-01-03T09:45:00+03:30',timezone:'Asia/Tehran',localDate:'2027-01-03',state:'scheduled',...(role==='P'?{}:{patientDisplayName:'Fixture patient record label'})}
    const base='https://127.0.0.1:3100'
    await ctx.route('**/*',async r=>{
      const u=new URL(r.request().url()),path=u.pathname
      if(!['https://127.0.0.1:3100','http://127.0.0.1:3100'].includes(u.origin))return r.abort()
      if(path==='/')return r.fulfill({contentType:'text/html',body:html})
      if(!path.startsWith('/v1/')){
        if(clinic){
          const file=resolve(clinicDir,'.'+path)
          if(file.startsWith(clinicDir+sep)){
            try{return r.fulfill({body:await readFile(file),contentType:({'.js':'application/javascript','.css':'text/css','.ttf':'font/ttf','.png':'image/png','.json':'application/json'})[extname(file)]||'application/octet-stream'})}catch{}
          }
        }
        return r.fulfill({status:404,body:''})
      }
      requests++
      let status=200,value
      if(path.endsWith('/csrf')){if(!logged){status=401;value={code:'unauthenticated',message:'fixture',correlationId:id(9)}}else value={csrfToken:'a'.repeat(64)}}
      else if(path.endsWith('/challenges'))value={challengeId:id(1),expiresAt:'2027-01-03T00:00:00Z'}
      else if(path.endsWith('/verify')){logged=true;value={csrfToken:'a'.repeat(64),expiresAt:'2027-01-03T00:00:00Z'}}
      else if(path.endsWith('/me'))value={id:id(2),revision:'1',displayName:'Synthetic '+app}
      else if(path.endsWith('/contexts'))value={items:[{id:id(3),role,label:'Fixture allowed',workspaceId:id(10),...(role==='P'?{recordId:id(9)}:{siteId:id(5)})},{id:id(4),role:other,label:'Fixture forbidden'}]}
      else if(path==='/v1/agenda'){
        assert.equal(r.request().headers()['x-context-id'],id(3))
        value={items:[appointment]}
      }
      else if(path==='/v1/booking-requests'&&r.request().method()==='POST'){
        assert.equal(role,'P');assert.equal(r.request().headers()['x-context-id'],id(3));assert(r.request().headers()['idempotency-key'])
        const body=r.request().postDataJSON();assert.equal(body.kind,'cancel');assert.equal(body.baseRevision,'2');assert.equal(body.recordId,id(9))
        mutations++;value={id:id(20),revision:'1',recordId:id(9),siteId:id(5),state:'pending',kind:'cancel',desiredWindows:[],reason:'patient_request',expiresAt:'2027-01-03T11:00:00Z',isDue:false,appointmentId:id(8),serviceId:id(6)}
      }
      else if(path.endsWith('/arrival')||path.endsWith('/confirm')){
        assert.notEqual(role,'P');assert.equal(r.request().headers()['x-context-id'],id(3));assert.equal(r.request().headers()['if-match'],'"2"');assert(r.request().headers()['idempotency-key'])
        mutations++;value={...appointment,...(path.endsWith('/arrival')?{arrivalAt:'2027-01-03T09:05:00+03:30'}:{state:'confirmed'}),revision:'3'}
      }
      else if(path.endsWith('/logout')){logged=false;value={ok:true}}
      else return r.abort()
      await r.fulfill({status,contentType:'application/json',body:JSON.stringify(value)})
    })
    await page.goto(base);await page.waitForTimeout(500)
    assert.equal(await page.getByText('اتصال محلی آزمایشی · بدون داده واقعی').count(),0)
    assert.equal(requests,0,'demo must not request IAM')
    await page.goto('http://127.0.0.1:3100/?arama=synthetic')
    await (clinic?page.getByText('حالت آزمایشی وب فقط روی HTTPS محلی و مرورگر دارای قفل نشست فعال است.'):page.getByRole('alert')).waitFor();assert.equal(requests,0)
    await page.goto(base+'/?arama=synthetic')
    await page.getByLabel('شناسه آزمایشی').fill('fixture-test')
    await page.getByRole('button',{name:'دریافت کد آزمایشی'}).click()
    await page.getByLabel('کد یک‌بارمصرف').fill('123456')
    await page.getByRole('button',{name:'ورود',exact:true}).click()
    await (clinic?page.getByText('Synthetic '+app,{exact:true}):page.getByRole('heading',{name:'Synthetic '+app})).waitFor()
    const allowed=page.getByRole('button',{name:/Fixture allowed/})
    await allowed.click();await (clinic?page.getByText('محیط انتخاب‌شده',{exact:true}):page.getByRole('heading',{name:'محیط انتخاب‌شده'})).waitFor()
    assert.equal(await page.getByText('Fixture forbidden',{exact:false}).count(),0)
    await page.getByRole('button',{name:'دریافت تقویم'}).click()
    await page.getByText(/نوبت Synthetic service/).waitFor()
    assert.equal(await page.getByText('Fixture patient record label',{exact:false}).count(),role==='P'?0:1)
    const label=role==='P'?'درخواست لغو این نوبت':clinic?'ثبت ورود بیمار':'تأیید نوبت'
    if(role==='P')assert.equal(await page.getByRole('button',{name:'تأیید نوبت',exact:true}).count(),0)
    if(clinic)assert.equal(await page.getByRole('button',{name:'شروع جلسه بالینی',exact:true}).count(),0)
    await page.getByRole('button',{name:label,exact:true}).click()
    await page.getByText('پاسخ عملیات از سرور دریافت شد.',{exact:true}).waitFor()
    assert.equal(mutations,1)
    await page.getByRole('button',{name:'خروج',exact:true}).click()
    await page.getByLabel('شناسه آزمایشی').waitFor()
    await ctx.close();console.log(app+': demo / insecure gate / fixture login / role filtering / select / agenda / role-specific command / logout PASS')
  }
}finally{await browser.close()}
