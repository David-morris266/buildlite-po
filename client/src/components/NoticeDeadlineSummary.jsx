import {useEffect,useState} from 'react';
import {getPaymentAuthority} from '../api/paymentNotices';
import {dateLabel} from './PaymentCertificateReconcile';
export default function NoticeDeadlineSummary({packageId,certificate}){
 const [readiness,setReadiness]=useState(null),[error,setError]=useState('');
 useEffect(()=>{let active=true;setReadiness(null);setError('');if(!packageId||!certificate?.id)return;getPaymentAuthority(packageId,certificate.id).then(value=>{if(active){setReadiness(value.readiness);setError('');}}).catch(()=>{if(active)setError('Notice readiness unavailable; refresh the governing timetable before acting.');});return()=>{active=false;};},[packageId,certificate?.id,certificate?.version]);
 const notice=readiness?.paymentNotice,issued=notice?.internalStatus==='issued'||notice?.state==='issued',deadline=notice?.deadline,state=deadline?.riskState||deadline?.state;
 if(readiness?.configuration?.mode==='certificate_only')return <p className="po-cert-deadline">Payment Notice: not required by the governing notice mode.</p>;
 return <div className={'po-cert-deadline'+(!issued&&['overdue','today','approaching'].includes(state)?' po-cert-deadline--urgent':'')} role="status"><strong>Payment Notice deadline: {dateLabel(deadline?.date||certificate?.paymentTimetable?.dates?.paymentNoticeDeadline)||'Unavailable'}</strong><span>{error||(!readiness?'Server readiness pending':issued?'Internally issued; contractual service unverified':state==='overdue'?'Overdue — escalate':state==='today'?'Due today':state==='approaching'?'Approaching deadline':'Governing PO timetable; preparation/issue is not service.')}</span></div>;
}
