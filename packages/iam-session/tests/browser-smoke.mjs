import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {resolve,extname,sep} from 'node:path'
import {chromium} from 'playwright'
const browser=await chromium.launch({executablePath:process.env.ARAMA_TEST_BROWSER_BINARY||undefined,headless:true,args:['--disable-background-networking']})
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
try{
  const clinicDir=process.env.ARAMA_TEST_CLINIC_WEB_DIR?resolve(process.env.ARAMA_TEST_CLINIC_WEB_DIR):undefined
  for(const [app,role,other] of [['patient','P','T'],['therapist','T','G'],...(clinicDir?[['clinic','R','G'],['clinic','M','G']]:[])]){
    const clinic=app==='clinic'
    const html=await readFile(clinic?resolve(clinicDir,'index.html'):new URL('../../../apps/'+app+'/dist/Arama'+(app==='patient'?'-Patient':'')+'.html',import.meta.url),'utf8')
    const ctx=await browser.newContext({serviceWorkers:'block'})
    const page=await ctx.newPage();let logged=false,requests=0,mutations=0,checkoutMutations=0,comMutations=0,adminMutations=0,assetMutations=0,catalogMutations=0,shareMutations=0,seriesMutations=0,accessMutations=0,patientInviteSent=false,showSecond=false
    const site={id:id(5),revision:'1',name:'Synthetic site',timezone:'Asia/Tehran',locationType:'physical'}
    const service={id:id(6),name:'Synthetic service',modality:'in_person',durationsMinutes:[45]}
    const practitioner={id:id(7),displayName:'Synthetic practitioner',profession:'occupational_therapy',specialties:[],revision:'1'}
    const appointment={id:id(8),revision:'2',site,service,practitioner,recordId:id(9),startsAt:'2027-01-03T09:00:00+03:30',endsAt:'2027-01-03T09:45:00+03:30',timezone:'Asia/Tehran',localDate:'2027-01-03',state:'scheduled',...(role==='R'?{seriesId:id(82),seriesRevision:'1'}:{}),...(role==='P'?{}:{patientDisplayName:'Fixture patient record label'})}
    const seriesSlot={startsAt:'2027-01-03T10:00:00+03:30',endsAt:'2027-01-03T10:45:00+03:30'}
    const seriesItem={id:appointment.id,revision:appointment.revision,startsAt:appointment.startsAt,endsAt:appointment.endsAt,proposedStartsAt:seriesSlot.startsAt,proposedEndsAt:seriesSlot.endsAt}
    const shift={id:id(61),revision:'4',siteId:site.id,practitionerId:practitioner.id,weekday:7,localStart:'09:00',localEnd:'12:00',effectiveFrom:'2027-01-03'}
    const member={id:id(62),revision:'3',workspaceId:id(10),displayName:'Synthetic clinician',status:'active',siteIds:[site.id]}
    const exception={id:id(63),revision:'2',siteId:site.id,practitionerId:practitioner.id,kind:'break',startsAt:'2027-01-03T09:00:00+03:30',endsAt:'2027-01-03T10:00:00+03:30'}
    const block={id:id(64),revision:'2',startsAt:'2027-01-03T09:00:00Z',endsAt:'2027-01-03T10:00:00Z'}
    const invite={id:id(65),state:'pending',expiresAt:'2027-01-03T00:00:00Z'}
    const accessInvite={id:id(91),state:'pending',expiresAt:invite.expiresAt}
    let lifecycleMutations=0,lifecycleRecord={id:id(9),revision:'1',displayName:'Synthetic linked record',state:'active'}
    let accessReview={id:id(92),recordId:id(9),invitationId:id(93),kind:'caregiver',state:'pending',createdAt:'2027-01-01T08:00:00Z',actionIds:['patient.identity.read'],canGrant:false,evidence:{id:id(94),decision:'approve',expiresAt:invite.expiresAt}}
    const fixtureBody=Buffer.from('ARAMA SYNTHETIC FIXTURE'),assetId=id(66),link={id:id(67),assetId,state:'accepted'}
    const noteCase={id:id(71),revision:'1',recordId:id(9),category:'Synthetic note case',state:'active'}
    const privateNote={id:id(72),revision:'1',revisionId:id(73),version:1,authorLabel:practitioner.displayName,recordedAt:'2027-01-01T08:00:00Z',kind:'clinical',body:'Synthetic private body not shared'}
    const sharedNote={version:1,authorLabel:practitioner.displayName,recordedAt:privateNote.recordedAt,kind:'shared',shareId:id(74),sharedExcerpt:'Synthetic browser excerpt'}
    const audience={id:id(75),kind:'caregiver',label:'Synthetic approved recipient'}
    const base='https://127.0.0.1:3100'
    await ctx.route('**/*',async r=>{
      const u=new URL(r.request().url()),path=u.pathname
      if(!['https://127.0.0.1:3100','http://127.0.0.1:3100'].includes(u.origin))return r.abort()
      if(path==='/')return r.fulfill({contentType:'text/html',body:html})
      // A script-free same-origin source for the real cross-tab storage event.
      // An empty 404 is not a document on every Chromium version.
      if(u.origin===base&&path==='/fixture-fence-source')return r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><title>Fence source</title>'})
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
      else if(path.endsWith('/contexts'))value={items:[{id:id(3),role,label:'Fixture allowed',workspaceId:id(10),...(role==='P'?{recordId:id(9)}:role==='M'?{}:{siteId:id(5)})},{id:id(4),role:other,label:'Fixture forbidden'}]}
      else if(path==='/v1/agenda'){
        assert.equal(r.request().headers()['x-context-id'],id(3))
        value={items:[appointment,...(showSecond?[{...appointment,id:id(81),service:{...service,name:'Other fixture service'}}]:[])]}
      }
      else if(path==='/v1/booking-requests'&&r.request().method()==='GET')value={items:[]}
      else if(path.endsWith('/plans')){assert.equal(role,'P');value={items:[]}}
      else if(path.endsWith('/followups')){assert.equal(role,'T');value={items:[]}}
      else if(path.endsWith('/me/practitioner-profile')){assert.equal(role,'T');value=practitioner}
      else if(path.endsWith('/practitioners/'+practitioner.id)&&r.request().method()==='PATCH'){assert.equal(role,'T');assert.deepEqual(r.request().postDataJSON(),{profession:practitioner.profession,specialties:['Synthetic specialty']});catalogMutations++;value={...practitioner,revision:'2',specialties:['Synthetic specialty']}}
      else if(path.endsWith('/provider-candidates')){assert.equal(role,'M');value={items:[{id:member.id,practitionerId:practitioner.id,label:practitioner.displayName}]}}
      else if(path.endsWith('/providers')&&r.request().method()==='POST'){assert.equal(role,'M');const b=r.request().postDataJSON();assert.equal(b.practitionerId,practitioner.id);assert.equal(b.membershipId,member.id);assert.equal(b.siteId,site.id);catalogMutations++;value={id:id(83),revision:'1',serviceId:service.id,...b}}
      else if(path.endsWith('/availability/preview')){assert.equal(role,'R');value={advisory:true,windows:[seriesSlot]}}
      else if(path.endsWith('/series-reschedule-impact')){assert.equal(role,'R');const b=r.request().postDataJSON();assert.equal(b.scope,'all');assert.equal(b.seriesRevision,'1');value={advisory:true,canApply:true,targetId:appointment.id,seriesId:appointment.seriesId,revision:appointment.revision,seriesRevision:'1',scope:'all',items:[seriesItem]}}
      else if(path.endsWith('/reschedule')){assert.equal(role,'R');const b=r.request().postDataJSON();assert.deepEqual(b.reviewedIds,[appointment.id]);assert.equal(b.scope,'all');seriesMutations++;value={items:[{...appointment,...seriesSlot,revision:'3',seriesRevision:'2'}]}}
      else if(path.endsWith('/services/admin')){assert.equal(role,'M');value={items:[{...service,active:true,revision:'1'}]}}
      else if(path.endsWith('/services/'+service.id+'/impact')){assert.equal(role,'M');value={advisory:true,canApply:true,affectedCount:0,appointmentIds:[],truncated:false,revision:'1',hasPendingRequests:false}}
      else if(path.endsWith('/services/'+service.id)&&r.request().method()==='PATCH'){assert.equal(role,'M');assert.deepEqual(r.request().postDataJSON(),{name:'Synthetic renamed browser service',durationsMinutes:[45],active:true});catalogMutations++;value={...service,name:'Synthetic renamed browser service',active:true,revision:'2'}}
      else if(path.endsWith('/me/shared-note-cases')){assert.equal(role,'P');value={items:[{id:noteCase.id}]}}
      else if(path.endsWith('/records/'+id(9)+'/cases')){assert.equal(role,'T');value={items:[noteCase]}}
      else if(path.endsWith('/cases/'+noteCase.id)){assert.equal(role,'T');value={kind:'clinical',case:noteCase}}
      else if(path.endsWith('/cases/'+noteCase.id+'/notes')){value={items:role==='P'?[sharedNote]:[privateNote]}}
      else if(path.endsWith('/notes/'+privateNote.id+'/share-options')){assert.equal(role,'T');value={noteId:privateNote.id,version:1,revision:'1',recipients:[audience],shares:[]}}
      else if(path.endsWith('/notes/'+privateNote.id+'/shares')){assert.equal(role,'T');assert.deepEqual(r.request().postDataJSON(),{version:1,patientGrantId:audience.id,sharedExcerpt:sharedNote.sharedExcerpt});shareMutations++;value={ok:true,shareId:sharedNote.shareId}}
      else if(path.endsWith('/availability-exceptions')&&r.request().method()==='GET'){assert.equal(role,'T');value={items:[exception]}}
      else if(path.endsWith('/availability-exceptions/'+exception.id)){assert.equal(role,'T');assert.equal(r.request().headers()['if-match'],'"2"');assert.equal(r.request().postDataJSON().kind,'leave');adminMutations++;value={...exception,kind:'leave',revision:'3'}}
      else if(path.endsWith('/private-blocks')&&r.request().method()==='GET'){assert.equal(role,'T');value={items:[block]}}
      else if(path.endsWith('/private-blocks/'+block.id+'/revoke')){assert.equal(role,'T');assert.equal(r.request().headers()['if-match'],'"2"');adminMutations++;value={...block,revision:'3',revokedAt:'2027-01-02T00:00:00Z'}}
      else if(path.endsWith('/invitations')){assert.equal(role,'M');assert.deepEqual(r.request().postDataJSON(),{recipient:'fixture-browser-staff',role:'R',siteIds:[site.id],actionIds:['workspace.read']});adminMutations++;value=invite}
      else if(path.endsWith('/invitations/'+invite.id+'/revoke')){assert.equal(role,'M');adminMutations++;value={id:invite.id}}
      else if(path.endsWith('/attachment-links')){assert.equal(role,'T');assert.equal(u.searchParams.get('parentId'),id(9));value={items:[]}}
      else if(path.endsWith('/attachments')&&r.request().method()==='POST'){assert.equal(role,'T');assert.deepEqual(r.request().postDataJSON(),{parentKind:assetMutations===4?'conversation':'record',parentId:assetMutations===4?id(43):id(9),expectedBytes:fixtureBody.length,mime:'text/plain'});assetMutations++;value={assetId,state:'pending',uploadPath:'/v1/attachments/'+assetId+'/content',expiresAt:'2027-01-03T00:00:00Z'}}
      else if(path.endsWith('/attachments/'+assetId+'/content')){assert.equal(role,'T');assert.equal(r.request().method(),'PUT');assert.deepEqual(r.request().postDataBuffer(),fixtureBody);assetMutations++;value={id:assetId,revision:'2',state:'accepted'}}
      else if(path.endsWith('/attachments/'+assetId+'/links')){assert.equal(role,'T');assert.deepEqual(r.request().postDataJSON(),{parentKind:'record',parentId:id(9)});assetMutations++;value=link}
      else if(path.endsWith('/attachment-links/'+link.id+'/content')){assert.equal(role,'T');return r.fulfill({body:fixtureBody,contentType:'application/octet-stream'})}
      else if(path.endsWith('/attachment-links/'+link.id+'/revoke')){assert.equal(role,'T');assetMutations++;value={ok:true}}
      else if(path.endsWith('/shifts')&&r.request().method()==='GET'){assert.notEqual(role,'P');value={items:[shift]}}
      else if(path.endsWith('/shifts/'+shift.id+'/impact')){assert.equal(role,'T');assert.equal(r.request().postDataJSON().revision,'4');assert.equal(r.request().postDataJSON().localEnd,'13:00');value={advisory:true,canApply:true,affectedCount:0,appointmentIds:[],truncated:false,revision:'4'}}
      else if(path.endsWith('/shifts/'+shift.id)){assert.equal(role,'T');assert.equal(r.request().headers()['if-match'],'"4"');assert(r.request().headers()['idempotency-key']);assert.equal(r.request().postDataJSON().localEnd,'13:00');adminMutations++;value={...shift,localEnd:'13:00',revision:'5'}}
      else if(path.endsWith('/memberships')){assert.equal(role,'M');value={items:[member]}}
      else if(path.endsWith('/memberships/'+member.id+'/authority')){assert.equal(role,'M');value={id:member.id,siteId:site.id,revision:'3',roles:['T'],effectiveActionIds:['workspace.read'],actions:[{actionId:'schedule.shift.change',scope:'none',canGrant:true,canRevoke:false}]}}
      else if(path.endsWith('/memberships/'+member.id+'/permissions')){assert.equal(role,'M');assert.equal(r.request().headers()['if-match'],'"3"');assert.deepEqual(r.request().postDataJSON(),{siteIds:[site.id],reason:'Synthetic reason',grantActionIds:['schedule.shift.change']});adminMutations++;value={...member,revision:'4'}}
      else if(path.endsWith('/sites')){assert.notEqual(role,'P');value={items:[site]}}
      else if(path.endsWith('/sites/'+site.id)&&r.request().method()==='PATCH'){assert.equal(role,'M');assert.equal(r.request().headers()['if-match'],'"1"');assert.deepEqual(r.request().postDataJSON(),{name:'Synthetic renamed browser branch'});adminMutations++;value={...site,name:'Synthetic renamed browser branch',revision:'2'}}
      else if(path.endsWith('/records/'+id(9)+'/access-invitations')){
        assert.equal(role,'M')
        if(r.request().method()==='GET')value={items:patientInviteSent?[{...accessInvite,kind:'caregiver',actionIds:['patient.identity.read'],canRevoke:true}]:[]}
        else{assert.deepEqual(r.request().postDataJSON(),{recipient:'fixture-browser-patient',kind:'caregiver',actionIds:['patient.identity.read']});assert(r.request().headers()['idempotency-key']);accessMutations++;patientInviteSent=true;value=accessInvite}
      }
      else if(path.endsWith('/invitations/'+accessInvite.id+'/revoke')){assert.equal(role,'M');assert.deepEqual(r.request().postDataJSON(),{reason:'issuer_cancelled'});patientInviteSent=false;accessMutations++;value={id:accessInvite.id}}
      else if(path==='/v1/identity-reviews'){assert.equal(role,'M');value={items:[accessReview]}}
      else if(path.endsWith('/identity-reviews/'+accessReview.id+'/decide')){assert.deepEqual(r.request().postDataJSON(),{decision:'approve',evidenceRef:accessReview.evidence.id,reason:'Synthetic browser decision'});accessMutations++;value={id:accessReview.id};accessReview={...accessReview,state:'approved',evidence:undefined,canGrant:true}}
      else if(path.endsWith('/records/'+id(9)+'/access-grants')){assert.deepEqual(r.request().postDataJSON(),{invitationId:accessReview.invitationId,reviewId:accessReview.id,actionIds:accessReview.actionIds});accessMutations++;value={id:id(95),revision:'1'};accessReview={...accessReview,canGrant:false,grant:{...value,state:'active',canRevoke:true}}}
      else if(path.endsWith('/access-grants/'+id(95)+'/revoke')){assert.equal(r.request().headers()['if-match'],'"1"');accessMutations++;value={id:id(95),revision:'2'};accessReview={...accessReview,grant:{...value,state:'revoked',canRevoke:false}}}
      else if(path.endsWith('/records/'+id(9)+'/lifecycle')){
        assert.equal(role,'M');const targetState=lifecycleRecord.state==='active'?'archived':'active'
        if(r.request().method()==='GET')value={id:lifecycleRecord.id,revision:lifecycleRecord.revision,state:lifecycleRecord.state,targetState,openAppointments:2,pendingRequests:1,openPlans:1,unsettledCharges:1,reviewToken:'a'.repeat(64)}
        else{assert.deepEqual(r.request().postDataJSON(),{targetState,reviewToken:'a'.repeat(64),acknowledged:true,reason:'administrative'});assert.equal(r.request().headers()['if-match'],'"'+lifecycleRecord.revision+'"');lifecycleMutations++;lifecycleRecord={...lifecycleRecord,state:targetState,revision:String(+lifecycleRecord.revision+1)};value=lifecycleRecord}
      }
      else if(path.endsWith('/records/'+id(9))){assert.notEqual(role,'P');value=lifecycleRecord}
      else if(path==='/v1/booking-requests'&&r.request().method()==='POST'){
        assert.equal(role,'P');assert.equal(r.request().headers()['x-context-id'],id(3));assert(r.request().headers()['idempotency-key'])
        const body=r.request().postDataJSON();assert.equal(body.kind,'cancel');assert.equal(body.baseRevision,'2');assert.equal(body.recordId,id(9))
        mutations++;value={id:id(20),revision:'1',recordId:id(9),siteId:id(5),state:'pending',kind:'cancel',desiredWindows:[],reason:'patient_request',expiresAt:'2027-01-03T11:00:00Z',isDue:false,appointmentId:id(8),serviceId:id(6)}
      }
      else if(path.endsWith('/arrival')||path.endsWith('/confirm')){
        assert.notEqual(role,'P');assert.equal(r.request().headers()['x-context-id'],id(3));assert.equal(r.request().headers()['if-match'],'"2"');assert(r.request().headers()['idempotency-key'])
        mutations++;value={...appointment,...(path.endsWith('/arrival')?{arrivalAt:'2027-01-03T09:05:00+03:30'}:{state:'confirmed'}),revision:'3'}
      }
      else if(path==='/v1/workspaces/'+id(10))value={id:id(10),revision:'1',kind:clinic?'clinic':'private_practice',name:clinic?'Synthetic clinic':'Synthetic private workspace'}
      else if(path.endsWith('/checkout')){
        assert.equal(r.request().headers()['x-context-id'],id(3))
        value={charge:{id:id(30),appointmentId:id(8),revision:'1',state:'assessed',currencyCode:'IRR',reviewRequired:false,assessedMinor:'100000',netReceivedMinor:'0',balanceMinor:'100000'},ownerKind:clinic?'clinic':'private_practice',payeeName:clinic?'Synthetic clinic':'Synthetic practice',mode:'full',depositMinor:'0',onlineDueMinor:'100000',onlineEnabled:role==='P',synthetic:true}
      }
      else if(path.endsWith('/checkout-intents')){
        assert.equal(role,'P');assert.equal(r.request().headers()['if-match'],'"1"');assert(r.request().headers()['idempotency-key']);assert.deepEqual(r.request().postDataJSON(),{})
        checkoutMutations++;value={id:id(31),chargeId:id(30),amountMinor:'100000',currencyCode:'IRR',expiresAt:'2027-01-03T11:00:00Z',state:'pending',synthetic:true}
      }
      else if(path.endsWith('/simulate')){
        assert.equal(role,'P');assert.deepEqual(r.request().postDataJSON(),{success:true});checkoutMutations++;value={id:id(31),chargeId:id(30),amountMinor:'100000',currencyCode:'IRR',expiresAt:'2027-01-03T11:00:00Z',state:'succeeded',synthetic:true}
      }
      else if(path.endsWith('/payments')){
        assert(clinic);assert.equal(r.request().postDataJSON().method,'cash');assert.equal(r.request().postDataJSON().amount.amountMinor,'10000');checkoutMutations++;value={id:id(33),method:'cash',chargeId:id(30),cashDayId:id(34),movementId:id(35),recordedAt:'2027-01-03T08:00:00Z',currencyCode:'IRR',receiptNumber:'SYN-TEST',signedAmountMinor:'10000'}
      }
      else if(path.endsWith('/conversation-cases')){assert.equal(role,'T');value={items:[{id:id(41)}]}}
      else if(path.endsWith('/conversation-peers'))value={items:[{id:id(42),role:'P',label:'Fixture peer'}]}
      else if(path.endsWith('/conversations')){if(r.request().method()==='GET')value={items:[]};else{assert.deepEqual(r.request().postDataJSON(),{peerContextId:id(42)});comMutations++;value={id:id(43),revision:'1',state:'active',title:'Fixture peer'}}}
      else if(path.endsWith('/messages')){const b=r.request().postDataJSON();assert.equal(b.body,'Synthetic browser message');comMutations++;if(b.assetIds)assert.deepEqual(b.assetIds,[assetId]);value={id:id(44),senderLabel:'Fixture therapist',sentAt:'2027-01-03T08:00:00Z',mine:true,kind:b.assetIds?'media':'text',body:'Synthetic browser message',attachmentLinkIds:b.assetIds?[link.id]:[]}}
      else if(path==='/v1/notifications')value={items:[{id:id(50),category:'message.new'}]}
      else if(path.includes('/notifications/')&&path.endsWith('/read')){comMutations++;value={ok:true}}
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
    await page.getByRole('button',{name:'دریافت خلاصه امروز'}).click()
    await page.getByText(/خلاصه سرور · نوبت‌ها در بازه/).waitFor()
    assert.equal(await page.getByText('نوبت‌های بازه',{exact:true}).count(),1)
    assert.equal(await page.getByText('برنامه‌های قابل مشاهده',{exact:true}).count(),role==='P'?1:0)
    assert.equal(await page.getByText('پیگیری‌های باز',{exact:true}).count(),role==='T'?1:0)
    await page.getByRole('button',{name:'دریافت تقویم'}).click()
    await page.getByText(/نوبت Synthetic service/).waitFor()
    assert.equal(await page.getByText('Fixture patient record label',{exact:false}).count(),role==='P'?0:1)
    if(role!=='P'){
      await page.getByRole('button',{name:'پرونده مراجع',exact:true}).click()
      await page.getByText('پرونده: Synthetic linked record',{exact:true}).waitFor()
      if(clinic)assert.equal(await page.getByRole('button',{name:'پرونده‌های درمانی مجاز'}).count(),0)
      if(role==='T'){
       await page.getByRole('button',{name:'فایل‌های مجاز پرونده',exact:true}).click()
       await page.getByRole('button',{name:'مرور ایجاد فایل نمونه',exact:true}).click()
       assert.equal(assetMutations,0)
       await page.getByRole('button',{name:'تأیید تغییر پیوست',exact:true}).click()
       await page.getByRole('button',{name:'ارسال محتوای ثابت نمونه',exact:true}).click()
       await page.getByRole('button',{name:'مرور پیوند فایل',exact:true}).click()
       await page.getByRole('button',{name:'تأیید تغییر پیوست',exact:true}).click()
       await page.getByRole('button',{name:'مشاهده محتوای نمونه',exact:true}).click()
       await page.getByText('محتوای نمونه تأییدشده',{exact:true}).waitFor()
       await page.getByRole('button',{name:'مرور لغو پیوند',exact:true}).click()
       await page.getByRole('button',{name:'تأیید تغییر پیوست',exact:true}).click()
       await page.getByText('دسترسی به پیوند نمونه لغو شد.',{exact:true}).waitFor()
       assert.equal(assetMutations,4)
      }

      await page.getByRole('button',{name:'نوبت‌ها',exact:true}).click()
      await page.getByText(/نوبت Synthetic service/).waitFor()
    }else assert.equal(await page.getByRole('button',{name:'پرونده مراجع'}).count(),0)
    if(role==='P'){
      showSecond=true
      await page.getByRole('button',{name:'دریافت تقویم'}).click()
      const first=page.getByText(/نوبت Synthetic service/).locator('..')
      const second=page.getByText(/نوبت Other fixture service/).locator('..')
      await second.waitFor()
      await first.getByLabel('از ساعت HH:mm').fill('09:00')
      assert.equal(await second.getByLabel('از ساعت HH:mm').inputValue(),'')
      showSecond=false
      await page.getByRole('button',{name:'دریافت تقویم'}).click()
      await first.waitFor()
      await second.waitFor({state:'detached'})
    }
    // The real browser offline/online events must hide all scoped data and not dispatch writes.
    // Let the preceding selection/read finish before measuring the offline fence.
    await page.waitForTimeout(350)
    const beforeOffline=requests
    await ctx.setOffline(true)
    await page.getByText('ارتباط قطع است؛ داده‌ها پنهان شده‌اند. هیچ درخواست جدیدی ارسال نمی‌شود.',{exact:true}).waitFor()
    assert.equal(await page.getByText(/نوبت Synthetic service/).count(),0)
    assert.equal(await page.getByRole('button',{name:'دریافت تقویم'}).count(),0)
    assert.equal(requests,beforeOffline)
    await ctx.setOffline(false)
    await allowed.waitFor()
    await page.getByRole('button',{name:'دریافت تقویم'}).waitFor()
    assert.equal(mutations,0)
    assert.equal(await page.getByText(/نوبت Synthetic service/).count(),0)
    await page.getByRole('button',{name:'دریافت تقویم'}).click()
    await page.getByText(/نوبت Synthetic service/).waitFor()
    const label=role==='P'?'درخواست لغو این نوبت':clinic?'ثبت ورود بیمار':'تأیید نوبت'
    if(role==='P')assert.equal(await page.getByRole('button',{name:'تأیید نوبت',exact:true}).count(),0)
    if(clinic)assert.equal(await page.getByRole('button',{name:'شروع جلسه بالینی',exact:true}).count(),0)
    await page.getByRole('button',{name:label,exact:true}).click()
    await page.getByText('پاسخ عملیات از سرور دریافت شد.',{exact:true}).waitFor()
    assert.equal(mutations,1)
    await page.getByRole('button',{name:'دریافت تقویم'}).click()
    await page.getByText(/نوبت Synthetic service/).waitFor()
    if(role==='T'){
      await page.getByRole('button',{name:'بررسی نوع محیط مالی'}).click()
      await page.getByRole('button',{name:'هزینه و پرداخت این نوبت'}).waitFor()
    }
    await page.getByRole('button',{name:'هزینه و پرداخت این نوبت'}).click()
    const invoice=page.getByText(clinic?'صورتحساب Synthetic clinic':'صورتحساب Synthetic practice',{exact:true})
    await invoice.waitFor()
    for(const width of [390,320]){
      await page.setViewportSize({width,height:844})
      await invoice.scrollIntoViewIfNeeded()
      for(const el of [invoice,page.getByRole('button',{name:'رسیدهای آنلاین آزمایشی',exact:true})]){
        const bounds=await el.boundingBox();assert(bounds&&bounds.x>=-1&&bounds.x+bounds.width<=width+1,'Invoice control overflows mobile viewport: '+app+' '+width)
      }
    }
    await page.setViewportSize({width:390,height:844})
    if(role==='P'){
      await page.getByRole('button',{name:'ایجاد درخواست پرداخت آزمایشی'}).click()
      await page.getByRole('button',{name:'شبیه‌سازی موفقیت پرداخت'}).click()
      await page.getByText(/succeeded/).waitFor();assert.equal(checkoutMutations,2)
    }else if(clinic){
      await page.getByLabel('مبلغ ریال (اختیاری برای آنلاین)').fill('10000')
      await page.getByRole('button',{name:'ثبت نقدی نمونه'}).click()
      await page.getByText('دریافت حضوری آزمایشی ثبت شد.',{exact:true}).waitFor();assert.equal(checkoutMutations,1)
    }else{
      await page.getByRole('button',{name:'پیام و اعلان',exact:true}).click()
      await page.getByRole('button',{name:'پرونده‌های دارای مجوز گفت‌وگو'}).click()
      await page.getByRole('button',{name:'پرونده '+id(41).slice(-8)}).click()
      await page.getByRole('button',{name:'طرف‌های مجاز'}).click()
      await page.getByRole('button',{name:'ایجاد گفت‌وگو با Fixture peer'}).click()
      await page.getByLabel('متن پیام آزمایشی؛ بدون اطلاعات واقعی').fill('Synthetic browser message')
      await page.getByRole('button',{name:'ارسال پیام آزمایشی'}).click()
      await page.getByText('پیام آزمایشی در سرور ثبت شد.',{exact:true}).waitFor();assert.equal(comMutations,2)
      await page.getByRole('button',{name:'ساخت پیام جدید با پیوست نمونه',exact:true}).click()
      await page.getByRole('button',{name:'مرور ایجاد فایل نمونه',exact:true}).click()
      await page.getByRole('button',{name:'تأیید تغییر پیوست',exact:true}).click()
      await page.getByRole('button',{name:'ارسال محتوای ثابت نمونه',exact:true}).click()
      await page.getByRole('button',{name:'مرور ارسال پیام و فایل نمونه',exact:true}).click()
      assert.equal(comMutations,2)
      await page.getByRole('button',{name:'تأیید ارسال یکجای پیام و فایل',exact:true}).click()
      await page.getByText('پیام و پیوست نمونه هم‌زمان در سرور ثبت شد. تاریخچه را تازه کنید.',{exact:true}).waitFor();assert.equal(comMutations,3);assert.equal(assetMutations,6)
    }
    if(role==='T'){
      await page.getByRole('button',{name:'مراجعان و شعبه',exact:true}).click()
      await page.getByRole('button',{name:'شعبه‌های مجاز',exact:true}).click()
      await page.getByRole('button',{name:site.name,exact:true}).click()
      await page.getByRole('button',{name:'شیفت‌های مجاز',exact:true}).click()
      await page.getByLabel('پایان ساعت محلی HH:mm').first().fill('13:00')
      await page.getByRole('button',{name:'پیش‌نمایش اثر تغییر شیفت',exact:true}).click()
      await page.getByText('مرور شیفت (هنوز ثبت نشده)',{exact:true}).waitFor()
      assert.equal(adminMutations,0)
      for(const width of [390,320]){
        await page.setViewportSize({width,height:844})
        const el=page.getByRole('button',{name:'تأیید و ذخیره شیفت',exact:true})
        await el.scrollIntoViewIfNeeded();const bounds=await el.boundingBox();assert(bounds&&bounds.x>=-1&&bounds.x+bounds.width<=width+1)
      }
      await page.getByRole('button',{name:'انصراف',exact:true}).click()
      assert.equal(adminMutations,0)
      await page.getByRole('button',{name:'پیش‌نمایش اثر تغییر شیفت',exact:true}).click()
      await page.getByRole('button',{name:'تأیید و ذخیره شیفت',exact:true}).click()
      await page.getByText('شیفت در سرور ذخیره شد؛ شیفت‌ها را دوباره دریافت کنید.',{exact:true}).waitFor()
      assert.equal(adminMutations,1)
      await page.getByRole('button',{name:'دریافت استثناهای تقویم',exact:true}).click()
      await page.getByRole('button',{name:'مرور تغییر به مرخصی',exact:true}).click()
      await page.getByText('مرور تغییر تقویم (هنوز ثبت نشده)',{exact:true}).waitFor()
      assert.equal(adminMutations,1)
      await page.getByRole('button',{name:'تأیید تغییر تقویم',exact:true}).click()
      await page.getByText('تغییر استثنای تقویم ثبت شد؛ فهرست را تازه کنید.',{exact:true}).waitFor()
      await page.getByRole('button',{name:'زمان‌های مسدود شخصی',exact:true}).click()
      await page.getByRole('button',{name:'مرور لغو مسدودی',exact:true}).click()
      await page.getByRole('button',{name:'تأیید تغییر تقویم',exact:true}).click()
      await page.getByText('تغییر مسدودی شخصی ثبت شد؛ فهرست را تازه کنید.',{exact:true}).waitFor()
      assert.equal(adminMutations,3)
      await page.getByRole('button',{name:'مراجعان و شعبه',exact:true}).click()
      await page.getByRole('button',{name:'دریافت پروفایل خودم',exact:true}).click()
      await page.getByLabel('تخصص‌ها، جداشده با کاما').fill('Synthetic specialty')
      await page.getByRole('button',{name:'مرور تغییر تخصص‌ها',exact:true}).click()
      assert.equal(catalogMutations,0)
      await page.getByRole('button',{name:'تأیید و ثبت تغییر',exact:true}).click()
      await page.getByText('تخصص‌های پروفایل ثبت شد؛ عنوان حرفه‌ای تأییدشده تغییر نکرد.',{exact:true}).waitFor()
      assert.equal(catalogMutations,1)
      await page.getByRole('button',{name:'نوبت‌ها',exact:true}).click()
      await page.getByRole('button',{name:'دریافت تقویم',exact:true}).click()
      await page.getByRole('button',{name:'پرونده مراجع',exact:true}).click()
      await page.getByRole('button',{name:'پرونده‌های درمانی مجاز',exact:true}).click()
      await page.getByRole('button',{name:noteCase.category+' · '+noteCase.id.slice(-8),exact:true}).click()
      await page.getByRole('button',{name:'یادداشت‌های مجاز',exact:true}).click()
      await page.getByRole('button',{name:'گیرندگان مجاز و اشتراک‌های این یادداشت',exact:true}).click()
      await page.getByRole('button',{name:new RegExp(audience.label)}).click()
      await page.getByLabel('گزیده قابل اشتراک (بدون اطلاعات واقعی)').fill(sharedNote.sharedExcerpt)
      await page.getByRole('button',{name:'مرور گزیده و گیرنده',exact:true}).click()
      assert.equal(shareMutations,0)
      await page.getByRole('button',{name:'تأیید اشتراک فقط این گزیده',exact:true}).click()
      await page.getByText('فقط گزیده مرورشده با گیرنده انتخاب‌شده اشتراک‌گذاری شد.',{exact:true}).waitFor();assert.equal(shareMutations,1)
    }else if(role==='M'){
      await page.getByRole('button',{name:'مراجعان و شعبه',exact:true}).click()
      await page.getByRole('button',{name:'شعبه‌های مجاز',exact:true}).first().click()
      await page.getByRole('button',{name:'دریافت اعضای کلینیک',exact:true}).click()
      await page.getByRole('button',{name:member.displayName+' · فعال',exact:true}).click()
      await page.getByRole('button',{name:'شعبه عضو: '+site.name,exact:true}).click()
      await page.getByRole('button',{name:'مشاهده مجوزهای فعلی',exact:true}).click()
      await page.getByRole('button',{name:'مدیریت شیفت‌ها · ندارد',exact:true}).click()
      await page.getByLabel('دلیل تغییر دسترسی (آزمایشی)').fill('Synthetic reason')
      await page.getByRole('button',{name:'مرور اعطای دسترسی',exact:true}).click()
      await page.getByText('مرور تغییر دسترسی (هنوز ثبت نشده)',{exact:true}).waitFor()
      assert.equal(adminMutations,0)
      await page.getByRole('button',{name:'تأیید درخواست تغییر دسترسی',exact:true}).click()
      await page.getByText('درخواست تغییر دسترسی در سرور ثبت شد؛ فهرست را تازه کنید.',{exact:true}).waitFor()
      assert.equal(adminMutations,1)
      await page.getByRole('button',{name:'شعبه دعوت: '+site.name,exact:true}).click()
      await page.getByLabel('شناسه آزمایشی گیرنده').fill('fixture-browser-staff')
      await page.getByRole('button',{name:'مرور دعوت عضو',exact:true}).click()
      assert.equal(adminMutations,1)
      await page.getByRole('button',{name:'تأیید دعوت عضو',exact:true}).click()
      await page.getByRole('button',{name:'مرور لغو دعوت',exact:true}).click()
      await page.getByRole('button',{name:'تأیید لغو دعوت',exact:true}).click()
      await page.getByText('دعوت آزمایشی لغو شد.',{exact:true}).waitFor()
      assert.equal(adminMutations,3)
      await page.getByRole('button',{name:site.name,exact:true}).click()
      await page.getByRole('button',{name:'دریافت کاتالوگ مدیریتی',exact:true}).click()
      await page.getByRole('button',{name:service.name+' · فعال',exact:true}).click()
      await page.getByLabel('نام خدمت',{exact:true}).last().fill('Synthetic renamed browser service')
      await page.getByRole('button',{name:'بررسی اثر تغییر خدمت',exact:true}).click()
      assert.equal(catalogMutations,0)
      await page.getByRole('button',{name:'تأیید و ثبت تغییر',exact:true}).click()
      await page.getByText('خدمت ثبت شد؛ کاتالوگ را تازه دریافت کنید.',{exact:true}).waitFor();assert.equal(catalogMutations,1)
      await page.getByRole('button',{name:'دریافت کاتالوگ مدیریتی',exact:true}).click()
      await page.getByRole('button',{name:service.name+' · فعال',exact:true}).click()
      await page.getByRole('button',{name:'درمانگران واجد شرایط انتساب',exact:true}).click()
      await page.getByRole('button',{name:'مرور انتساب '+practitioner.displayName,exact:true}).click()
      assert.equal(catalogMutations,1)
      await page.getByRole('button',{name:'تأیید انتساب درمانگر',exact:true}).click()
      await page.getByText('انتساب درمانگر ثبت شد؛ فهرست را دوباره دریافت کنید.',{exact:true}).waitFor();assert.equal(catalogMutations,2)
      await page.getByRole('button',{name:'نوبت‌ها',exact:true}).click()
      await page.getByRole('button',{name:'دریافت تقویم',exact:true}).click()
      await page.getByRole('button',{name:'پرونده مراجع',exact:true}).click()
      await page.getByRole('button',{name:'مرور اثر بایگانی',exact:true}).click()
      await page.getByText(/نوبت باز: 2/).waitFor();assert.equal(lifecycleMutations,0)
      await page.getByRole('button',{name:'تأیید بایگانی پرونده',exact:true}).click()
      await page.getByText('پرونده بایگانی شد؛ سوابق و تعهدهای قبلی حفظ شدند.',{exact:true}).waitFor();assert.equal(lifecycleMutations,1)
      assert.equal(await page.getByRole('button',{name:'مشاهده دعوت‌های خودم',exact:true}).count(),0)
      await page.getByRole('button',{name:'مرور بازگردانی',exact:true}).click()
      await page.getByRole('button',{name:'تأیید بازگردانی پرونده',exact:true}).click()
      await page.getByText('پرونده به حالت فعال بازگشت.',{exact:true}).waitFor();assert.equal(lifecycleMutations,2)
      await page.getByRole('button',{name:'مشاهده دعوت‌های خودم',exact:true}).click()
      await page.getByRole('button',{name:'همراه مجاز',exact:true}).click()
      await page.getByLabel('شناسه آزمایشی گیرنده',{exact:true}).last().fill('fixture-browser-patient')
      await page.getByRole('button',{name:'مرور دعوت بیمار / همراه',exact:true}).click()
      assert.equal(accessMutations,0)
      await page.getByRole('button',{name:'ثبت دعوت بیمار / همراه',exact:true}).click()
      await page.getByText(/دعوت آزمایشی ثبت شد: /).waitFor();assert.equal(accessMutations,1)
      await page.getByRole('button',{name:'مشاهده دعوت‌های خودم',exact:true}).click()
      await page.getByRole('button',{name:'مرور لغو دعوت',exact:true}).click()
      await page.getByRole('button',{name:'تأیید لغو دعوت',exact:true}).click()
      await page.getByText('دعوت آزمایشی لغو شد؛ فهرست را تازه کنید.',{exact:true}).waitFor();assert.equal(accessMutations,2)
      await page.getByRole('button',{name:'حساب و دعوت',exact:true}).click()
      await page.getByRole('button',{name:'مشاهده صف بررسی مستقل',exact:true}).click()
      await page.getByLabel('دلیل تصمیم یا لغو (آزمایشی)').fill('Synthetic browser decision')
      await page.getByRole('button',{name:'مرور تصمیم مستقل',exact:true}).click()
      assert.equal(accessMutations,2)
      await page.getByRole('button',{name:'تأیید و ثبت',exact:true}).click()
      await page.getByText(/تصمیم آزمایشی ثبت شد/).waitFor();assert.equal(accessMutations,3)
      await page.getByRole('button',{name:'مشاهده صف بررسی مستقل',exact:true}).click()
      await page.getByRole('button',{name:'مرور اعطای دسترسی',exact:true}).click()
      await page.getByRole('button',{name:'تأیید و ثبت',exact:true}).click()
      await page.getByText(/دسترسی محدود آزمایشی توسط سرور ثبت شد/).waitFor();assert.equal(accessMutations,4)
      await page.getByRole('button',{name:'مشاهده صف بررسی مستقل',exact:true}).click()
      await page.getByLabel('دلیل تصمیم یا لغو (آزمایشی)').fill('Synthetic withdrawal')
      await page.getByRole('button',{name:'مرور لغو دسترسی',exact:true}).click()
      await page.getByRole('button',{name:'تأیید و ثبت',exact:true}).click()
      await page.getByText(/دسترسی آزمایشی لغو شد/).waitFor();assert.equal(accessMutations,5)
      await page.getByRole('button',{name:'مراجعان و شعبه',exact:true}).click()
      await page.getByRole('button',{name:'دریافت تنظیمات محیط کاری',exact:true}).click()
      await page.getByLabel('نام جدید شعبه',{exact:true}).fill('Synthetic renamed browser branch')
      await page.getByRole('button',{name:'مرور تغییر نام شعبه',exact:true}).click()
      await page.getByText('مرور تنظیمات (هنوز ثبت نشده)',{exact:true}).waitFor();assert.equal(adminMutations,3)
      await page.getByRole('button',{name:'تأیید و ثبت تنظیمات',exact:true}).click()
      await page.getByText('نام شعبه ثبت شد؛ تنظیمات را دوباره دریافت کنید.',{exact:true}).waitFor();assert.equal(adminMutations,4)
    }else if(role==='R'){
      await page.getByRole('button',{name:'نوبت‌ها',exact:true}).click()
      await page.getByRole('button',{name:'دریافت تقویم',exact:true}).click()
      await page.getByRole('button',{name:'بررسی زمان جایگزین',exact:true}).click()
      await page.getByRole('button',{name:/مرور تغییر همه آینده سری/}).click()
      await page.getByText('مرور تغییر سری (هنوز ثبت نشده)',{exact:true}).waitFor()
      assert.equal(seriesMutations,0)
      await page.getByRole('button',{name:'تأیید تغییر همه نوبت‌های بررسی‌شده',exact:true}).click()
      await page.getByText('تغییر 1 نوبت سری در سرور ثبت شد؛ تقویم را دوباره دریافت کنید.',{exact:true}).waitFor()
      assert.equal(seriesMutations,1)
    }else if(role==='P'){
      await page.getByRole('button',{name:'برنامه و تمرین',exact:true}).click()
      await page.getByRole('button',{name:'یادداشت‌های اشتراک‌گذاری‌شده با من',exact:true}).click()
      await page.getByRole('button',{name:'پرونده · '+noteCase.id.slice(-8),exact:true}).click()
      await page.getByText(new RegExp(sharedNote.sharedExcerpt)).waitFor()
      assert.equal(await page.getByText(new RegExp(privateNote.body)).count(),0)
    }
    await page.getByRole('button',{name:'پیام و اعلان',exact:true}).click()
    await page.getByRole('button',{name:'اعلان‌ها',exact:true}).click()
    await page.getByRole('button',{name:'ثبت خواندن اعلان'}).click()
    await page.getByText('اعلان خوانده شد.',{exact:true}).waitFor()
    // A real second tab changes and immediately clears the shared fence. Even
    // delayed StorageEvents must redact the first tab and require explicit exit.
    const otherTab=await ctx.newPage()
    const fenceSource=await otherTab.goto(base+'/fixture-fence-source')
    assert.equal(fenceSource?.status(),200)
    assert.equal(await otherTab.evaluate(()=>location.origin),base)
    await otherTab.evaluate(()=>{
      const k='arama-synthetic-logout-pending'
      localStorage.setItem(k,'1')
      localStorage.removeItem(k)
    })
    await page.getByText('لغو نشست در سرور تایید نشده است.',{exact:true}).waitFor()
    assert.equal(await page.getByText('Synthetic '+app,{exact:true}).count(),0)
    assert.equal(await page.getByRole('button',{name:/Fixture allowed/}).count(),0)
    await otherTab.close()
    await page.getByRole('button',{name:'پیگیری خروج',exact:true}).click()
    await page.getByLabel('شناسه آزمایشی').waitFor()
    await ctx.close();console.log(app+' ('+role+'): demo / insecure gate / fixture login / role filtering / select / offline-lock / online-read-only / agenda / role-specific command / checkout or COM / notification / cross-tab logout fence / explicit logout PASS')
  }
}finally{await browser.close()}
