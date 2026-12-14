// Application theme preference (Product Owner, 11 Dec 2026): light is the default for anyone without a
// saved preference, dark is retained, and the choice is persisted per BuildLite user. There is no
// server-side preference store yet, so the choice is kept in this browser, keyed by the user's
// BuildLite user id (a different user on the same browser keeps their own choice). The last theme used
// on this browser is applied before sign-in so the page does not flash the other theme.
import {useCallback,useEffect,useState} from 'react';

export const THEMES=['light','dark'];
export const DEFAULT_THEME='light';
const LAST_KEY='buildlite.theme.last';
const userKey=userId=>`buildlite.theme.user.${userId}`;
const valid=value=>THEMES.includes(value)?value:null;
const read=key=>{try{return window.localStorage.getItem(key);}catch{return null;}};
const write=(key,value)=>{try{window.localStorage.setItem(key,value);}catch{/* storage unavailable: the theme still applies for this visit */}};

export function readThemePreference(userId){
 return (userId&&valid(read(userKey(userId))))||DEFAULT_THEME;
}
export function applyTheme(theme){
 const next=valid(theme)||DEFAULT_THEME;
 document.documentElement.dataset.theme=next;
 write(LAST_KEY,next);
 return next;
}
// Before the signed-in user is known (sign-in pages, first paint).
export function applyInitialTheme(){return applyTheme(valid(read(LAST_KEY))||DEFAULT_THEME);}
export function saveThemePreference(userId,theme){
 const next=applyTheme(theme);
 if(userId)write(userKey(userId),next);
 return next;
}
export function useThemePreference(userId){
 const [theme,setThemeState]=useState(()=>readThemePreference(userId));
 useEffect(()=>{setThemeState(applyTheme(readThemePreference(userId)));},[userId]);
 const setTheme=useCallback(next=>setThemeState(saveThemePreference(userId,next)),[userId]);
 return [theme,setTheme];
}
