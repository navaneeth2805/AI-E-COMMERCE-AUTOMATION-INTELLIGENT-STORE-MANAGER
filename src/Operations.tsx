import React, {useEffect, useState} from 'react';
import {AlertCircle, CheckCheck, ClipboardList, RotateCcw, ShoppingCart, Workflow, ChartColumn, Plus, RefreshCw} from 'lucide-react';
import {api, Badge, cash, Empty, Field, Form, GridTable, Modal, Row, Table} from './common';

export const operationsNav: [string,string,typeof AlertCircle][]=[
    ['exceptions','Exception center',AlertCircle],['purchase-orders','Purchase drafts',ClipboardList],
    ['profit','Gross profit',ChartColumn],['returns','Returns & exchanges',RotateCcw],
    ['rules','Automation rules',Workflow],['recovery','Cart recovery',ShoppingCart]
];
const descriptions: Record<string,string>={
    exceptions:'Review payment, stock and synchronization issues. Assign an owner and track each case.',
    'purchase-orders':'Review stock recommendations, adjust supplier quantities and approve purchase drafts.',
    profit:'Merchandise sales and recorded costs for paid order lines in the selected period.',
    returns:'Review returned items, record their condition and track the refund or exchange.',
    rules:'Preview and enable in-app stock alerts for a team role.',
    recovery:'Review abandoned carts and manage consent-based reminders.'
};
type Column=[string,(r:Row)=>React.ReactNode];
const options=(names:string[]):[string,string][]=>names.map(n=>[n,n]);
const fmtDate=(d:string)=>d?new Date(d).toLocaleString():'—';
const groups=['Needs attention','In progress','Resolved'];

function RulesEditor({path,close,saved}:{path:string,close:()=>void,saved:()=>void}){
    const [name,N]=useState(''),[threshold,T]=useState('5'),[role,R]=useState('Manager');
    const [matches,M]=useState<Row[]|null>(null),[error,E]=useState(''),[busy,B]=useState(false);
    async function submit(e:React.FormEvent){e.preventDefault();B(true);E('');
        try{const b={name,threshold:Number(threshold),audience:role};
            if(matches===null){M((await api(path+'/preview','POST',b)).matches)}
            else{await api(path,'POST',b);saved();close()}
        }catch(e){E((e as Error).message)}finally{B(false)}
    }
    return <Modal title="Build a stock rule" close={close}><form className="form" onSubmit={submit}>
        <label>Rule name<input required maxLength={160} value={name} onChange={e=>N(e.target.value)}/></label>
        <label>When available units fall below<input required type="number" min="1" max="1000000000" value={threshold} onChange={e=>{T(e.target.value);M(null)}}/></label>
        <label>Notify role<select value={role} onChange={e=>{R(e.target.value);M(null)}}>{options(['Manager','Staff','Owner','Administrator']).map(([k])=><option key={k}>{k}</option>)}</select></label>
        {matches&&<div className="op-preview"><strong>{matches.length} matching products</strong><p>{matches.slice(0,8).map(p=>p.name+' ('+p.available+')').join(', ')||'The rule will wait for a matching stock level.'}</p></div>}
        {error&&<p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{matches===null?'Preview matches':'Save disabled rule'}</button>
    </form></Modal>
}
function DraftLine({products,initial,path,close,saved}:{products:Row[],initial?:Row,path:string,close:()=>void,saved:()=>void}){
    const [pid,P]=useState(initial?.product_id||products[0]?.product_id||'');
    const p=products.find(r=>r.product_id===pid);
    if(!p)return <Modal close={close} title="Purchase draft"><Empty>Add an active product first.</Empty></Modal>;
    return <Modal title="Add purchase line" close={close}>
        <label className="op-label">Product<select value={pid} onChange={e=>P(e.target.value)}>{products.map(r=><option key={r.product_id} value={r.product_id}>{r.name} · {r.sku}</option>)}</select></label>
        <p className="op-preview">{p.available} available · {p.units_30d} sold in 30 days · {p.lead_time_days} days lead time · {p.reorder==null?'Manual quantity review':'Suggested quantity '+p.reorder}</p>
        <Form key={pid} fields={[{key:'supplier',label:'Supplier',value:p.supplier},{key:'quantity',label:'Quantity to purchase',type:'number',min:1,value:p.reorder>0?p.reorder:''},{key:'unit_cost',label:'Supplier unit cost',type:'number',step:'0.01',min:0,required:false,value:p.cost??''}]} close={close} submit="Save purchase line" action={async b=>{await api(path,'POST',{...b,product_id:pid});saved()}}/>
    </Modal>
}
function SourceRecord({record}:{record:Row}){
    const entries=Object.entries(record).filter(([,v])=>!Array.isArray(v));
    return <><dl className="op-facts">{entries.map(([k,v])=><React.Fragment key={k}><dt>{k.replaceAll('_',' ')}</dt><dd>{String(v??'—')}</dd></React.Fragment>)}</dl>{record.items&&<Table data={record.items} cols={[[ 'SKU',i=>i.sku],['Units',i=>i.quantity],['Unit price',i=>i.price]]}/>}
    {record.executions&&<Table data={record.executions} cols={[[ 'Time',v=>fmtDate(v.ts)],['Status',v=>v.status],['Result',v=>v.detail]]}/>}</>
}
export default function Operations({page,store,role,query,notify}:{page:string,store:Row,role:string,query:string,notify:(v:string)=>void}){
    const path='stores/'+store.store_id+'/'+page;
    const [data,D]=useState<Row|null>(null),[revision,V]=useState(0),[error,E]=useState(''),[modal,M]=useState<React.ReactNode>(null);
    const [tab,T]=useState(groups[0]),[busy,B]=useState(false),[byOrder,O]=useState(false);
    const reload=()=>V(n=>n+1),close=()=>M(null),money=(n:number)=>cash(n,store.currency);
    const manager=['Owner','Administrator','Manager'].includes(role),admin=['Owner','Administrator'].includes(role),staff=manager||role==='Staff';
    useEffect(()=>{let alive=true;D(null);E('');api(path+(page==='profit'?query:'')).then(v=>{if(alive)D(v)}).catch(e=>{if(alive)E(e.message)});return()=>{alive=false}},[path,query,revision]);
    async function perform(fn:()=>Promise<void>){B(true);E('');try{await fn()}catch(e){E((e as Error).message)}finally{B(false)}}
    function editor(title:string,fields:Field[],action:(b:Row)=>Promise<unknown>,submit='Save'){
        M(<Modal title={title} close={close}><Form fields={fields} close={close} action={async b=>{await action(b);reload()}} submit={submit}/></Modal>)
    }
    const button=(label:string,click:()=>void)=><button disabled={busy} onClick={click}>{label}</button>;
    let action:React.ReactNode,content:React.ReactNode;
    if(data){
        const rec:Row[]=data.records||[];
        if(page==='exceptions'){
            content=<><div className="op-tabs">{groups.map(g=><button key={g} aria-pressed={tab===g} onClick={()=>T(g)}>{g} <b>{rec.filter(r=>r.state===g).length}</b></button>)}</div>
                <GridTable data={rec.filter(r=>r.state===tab)} cols={[
                    ['Issue',r=><div className="op-detail"><b>{r.title}</b><small>{r.evidence}</small></div>],['Owner',r=>r.owner||'Unassigned'],
                    ['Occurrences',r=>r.seen],['Updated',r=>fmtDate(r.updated)],['Actions',r=><div className="actions">
                        {button('View source',()=>perform(async()=>{const source=await api(path+'/'+r.id);M(<Modal title={r.title} close={close}><SourceRecord record={source}/></Modal>)}))}
                        {staff&&r.active===1&&button('Manage',()=>editor('Manage case',[{key:'state',label:'Case status',options:options(groups),value:r.state},{key:'assignee',label:'Owner',options:[['','Unassigned'],...data.members.map((m:Row)=>[m.id,m.name] as [string,string])],value:r.assignee||''}],b=>api(path+'/'+r.id,'POST',b)))}
                        {admin&&data.canRetry&&r.kind==='Sync'&&r.active===1&&button('Retry sync',()=>perform(async()=>{try{await api(path+'/'+r.id,'POST',{action:'retry'});notify('Store sync completed')}finally{reload()}}))}
                    </div>]]}/></>
        }else if(page==='purchase-orders'){
            const edit=(p?:Row)=>M(<DraftLine path={path} products={data.products} initial={p} close={close} saved={reload}/>);
            if(manager)action=button('Add purchase line',()=>edit());
            const risk=data.products.filter((p:Row)=>p.health!=='In stock'&&p.health!=='Overstocked');
            content=<><section className="panel"><div className="panelhead"><h2>Reorder review</h2></div><Table data={risk} cols={[[ 'Product',p=>p.name],['Available',p=>p.available],['Suggested units',p=>p.reorder??'Manual review'],['Supplier',p=>p.supplier||'Unassigned'],['Action',p=>manager&&button('Draft line',()=>edit(p))]]}/></section>
            {rec.map(d=><section className="panel" key={d.id}><div className="panelhead"><div><h2>{d.supplier}</h2><p>{d.state} · {fmtDate(d.created)}</p></div>{manager&&d.state==='Draft'&&button('Approve draft',()=>editor('Approve purchase draft for '+d.supplier,[],()=>api(path+'/'+d.id,'POST',{}),'Approve for purchasing'))}</div>
                <Table data={d.lines} cols={[[ 'SKU',l=>l.sku],['Units',l=>l.quantity],['Unit cost',l=>l.unit_cost==null?'Missing':money(l.unit_cost)],['Line total',l=>l.unit_cost==null?'Missing':money(l.unit_cost*l.quantity)],['Evidence at review',l=>l.units_30d+' sold / 30 days · '+l.available+' available'],['Action',l=>manager&&d.state==='Draft'&&button('Edit line',()=>editor('Edit '+l.sku+' for '+d.supplier,[{key:'quantity',label:'Quantity to purchase',type:'number',min:1,value:l.quantity},{key:'unit_cost',label:'Supplier unit cost',type:'number',min:0,step:'0.01',required:false,value:l.unit_cost??''}],b=>api(path+'/'+d.id,'POST',{...b,action:'edit-line',product_id:l.product_id})))]]}/></section>)}</>
        }else if(page==='profit'){
            const products=data.products as Row[],missing=products.reduce((n,v)=>n+v.missing,0),sum=(k:string)=>products.reduce((n,v)=>n+v[k],0);
            const metrics=[['Merchandise revenue',money(sum('revenue'))],['Recorded cost',money(sum('cost'))],['Gross profit',missing?'Incomplete':money(sum('knownProfit'))],['Units missing cost',String(missing)]];
            content=<><div className="kpis">{metrics.map(([k,v])=><div className="panel kpi" key={k}><div className="klabel">{k}</div><div className="kvalue">{v}</div></div>)}</div>
            {missing>0&&<div className="notice">Paid units with unknown sale-time costs are flagged below. Known-cost units contributed {money(sum('knownProfit'))}.</div>}
            <div className="op-tabs">{['By product','By order'].map((v,i)=><button key={v} aria-pressed={byOrder===Boolean(i)} onClick={()=>O(Boolean(i))}>{v}</button>)}</div>
            <GridTable data={byOrder?data.orders:products} cols={[[byOrder?'Order':'SKU',v=>v.name],['Units',v=>v.units],['Revenue',v=>money(v.revenue)],['Recorded cost',v=>money(v.cost)],['Gross profit',v=>v.profit==null?'Incomplete':money(v.profit)],['Missing-cost units',v=>v.missing]]}/></>
        }else if(page==='returns'){
            function request(){if(!data!.lines.length){notify('No paid order lines are available for return');return}
                const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
                editor('Request return or exchange',[
                    {key:'line',label:'Order line',options:data!.lines.map((l:Row,i:number)=>[String(i),l.order_id+' · '+l.sku+' · '+l.remaining+' returnable'])},
                    {key:'quantity',label:'Quantity',type:'number',value:1,min:1},{key:'reason',label:'Reason'},
                    {key:'outcome',label:'Requested outcome',options:options(['Refund','Exchange'])},
                    {key:'replacement',label:'Replacement for exchange',options:[['','Select if exchanging'],...data!.products.map((p:Row)=>[p.product_id,p.name] as [string,string])]}
                ],b=>{const l=data!.lines[Number(b.line)];return api(path,'POST',{...b,order_id:l.order_id,sku:l.sku,request_id:requestId})},'Open return')
            }
            if(staff)action=button('Request return',request);
            content=<GridTable data={rec} cols={[[ 'Order',v=>v.order_id],['Item',v=>v.quantity+' × '+v.sku],['Reason',v=>v.reason],['Outcome',v=>v.outcome],['Status',v=><Badge value={v.status}/>],['Inspection',v=>v.condition||'Pending'],['Action',v=><div className="actions">{manager&&v.status==='NEW'&&<>{button('Inspect',()=>editor('Inspect returned units',[{key:'condition',label:'Condition',options:options(['Sellable','Damaged'])}],b=>api(path+'/'+v.return_id,'POST',{action:'inspect',...b}),'Confirm inspection'))}{button('Reject',()=>editor('Reject return?',[],()=>api(path+'/'+v.return_id,'POST',{action:'reject'}),'Reject return'))}</>}{manager&&v.status==='REFUND_PENDING'&&button('Check refund',()=>perform(async()=>{await api(path+'/'+v.return_id,'POST',{action:'confirm'});reload()}))}</div>]]}/>
        }else if(page==='rules'){
            if(manager)action=button('Build rule',()=>M(<RulesEditor path={path} close={close} saved={reload}/>));
            content=<GridTable data={rec} cols={[[ 'Rule',r=>r.name],['Condition',r=>'Available units < '+r.threshold],['Notify',r=>r.audience],['Status',r=>r.enabled?'Enabled':'Disabled'],['Actions',r=><div className="actions">
                {manager&&button('Preview',()=>perform(async()=>{const v=await api(path+'/preview','POST',r);M(<Modal title="Matching products" close={close}><Table data={v.matches} cols={[[ 'Product',v=>v.name],['Available units',v=>v.available]]}/></Modal>)}))}
                {manager&&button(r.enabled?'Disable':'Enable',()=>editor((r.enabled?'Disable ':'Enable ')+r.name+'?',[],()=>api(path+'/'+r.id,'POST',{enabled:!r.enabled}),r.enabled?'Disable rule':'Enable rule'))}</div>]]}/>
        }else if(page==='recovery'){
            const cfg=data.settings;
            if(manager)action=button('Reminder settings',()=>editor('Reminder settings',[{key:'enabled',label:'Send one reminder per eligible cart',options:[['off','Paused'],['on','Enabled']],value:cfg.enabled?'on':'off'},{key:'delay_hours',label:'Hours after abandonment',type:'number',min:1,value:cfg.delay_hours}],b=>api(path+'/settings','POST',{...b,enabled:b.enabled==='on'})));
            content=<><div className="panel feature"><h2>{cfg.enabled?'Reminders enabled':'Reminders paused'}</h2><p>{data.delivery} · One reminder after {cfg.delay_hours} hours. A purchase or withdrawn consent stops pending delivery.</p>
                {manager&&<div className="actions">{button('Record cart',()=>{if(!data.customers.length){notify('Add a customer first');return}
                    editor('Record abandoned cart',[{key:'cart_id',label:'Cart ID'},{key:'customer_id',label:'Customer',options:data.customers.map((c:Row)=>[c.customer_id,c.name])},{key:'total',label:'Cart total',type:'number',min:0,step:'0.01'},{key:'recovery_url',label:'HTTPS checkout URL',type:'url'}],b=>api(path,'POST',b))})}{button('Process due reminders',()=>perform(async()=>{const v=await api(path+'/run','POST',{});notify(v.delivered+' reminders processed');reload()}))}</div>}</div>
                <GridTable data={rec} cols={[[ 'Cart',v=>v.cart_id],['Customer',v=>v.customer||'Unknown'],['Total',v=>v.total==null?'—':money(v.total)],['Abandoned',v=>fmtDate(v.abandoned_at)],['Delivery',v=><Badge value={v.status}/>],['Action',v=>manager&&v.status!=='Recovered'&&button('Mark recovered',()=>editor('Mark this cart recovered?',[],()=>api(path,'POST',{cart_id:v.cart_id,recovered:true}),'Mark recovered'))]]}/></>
        }
    }
    return <><div className="pageheading"><div><h1>{operationsNav.find(n=>n[0]===page)?.[1]}</h1><p>{descriptions[page]}</p></div><div className="actions">{action}<button aria-label="Refresh records" onClick={reload}><RefreshCw size={15}/></button></div></div>
        {error&&<div role="alert" className="error">{error}</div>}<div className="stack">{data?content:!error&&<div className="panel empty">Loading store records…</div>}</div>{modal}</>
}
