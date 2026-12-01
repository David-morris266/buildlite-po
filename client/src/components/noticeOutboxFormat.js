// UK presentation for Outbox dates. Date-only values are contractual calendar dates and must
// not shift with the browser time zone; timestamps are shown in Europe/London time.
export function ukDate(value){
  const text=String(value||'');
  if(!/^\d{4}-\d{2}-\d{2}/.test(text))return '';
  return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(`${text.slice(0,10)}T00:00:00Z`));
}
export function ukDateTime(value){
  const parsed=new Date(value);
  if(!value||Number.isNaN(parsed.valueOf()))return '';
  return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/London'}).format(parsed);
}
