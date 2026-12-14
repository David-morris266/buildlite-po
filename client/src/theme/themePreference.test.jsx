// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
const principal=vi.hoisted(()=>({value:null}));
vi.mock('../auth/BuildLiteAuthProvider',()=>({useBuildLitePrincipal:()=>principal.value}));
import ThemeToggle from './ThemeToggle';
import {applyInitialTheme,readThemePreference,DEFAULT_THEME} from './themePreference';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
let host,root;
beforeEach(()=>{localStorage.clear();delete document.documentElement.dataset.theme;host=document.createElement('div');document.body.append(host);root=createRoot(host);principal.value={user:{id:'user-a'}};});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});
const render=async()=>act(async()=>root.render(<ThemeToggle/>));
const toggle=()=>host.querySelector('.app-theme-toggle');

it('new users get the light theme by default, before and after sign-in',async()=>{
 expect(DEFAULT_THEME).toBe('light');expect(applyInitialTheme()).toBe('light');expect(document.documentElement.dataset.theme).toBe('light');
 await render();expect(document.documentElement.dataset.theme).toBe('light');expect(toggle().getAttribute('aria-label')).toBe('Switch to dark theme');
});
it('the dark theme is retained and the choice persists for that user only',async()=>{
 await render();await act(async()=>toggle().click());
 expect(document.documentElement.dataset.theme).toBe('dark');expect(readThemePreference('user-a')).toBe('dark');expect(readThemePreference('user-b')).toBe('light');
 // Reload: the last theme is applied before sign-in, then the signed-in user's saved choice.
 await act(async()=>root.unmount());delete document.documentElement.dataset.theme;root=createRoot(host);
 expect(applyInitialTheme()).toBe('dark');await render();expect(document.documentElement.dataset.theme).toBe('dark');
 // A different user on the same browser keeps their own (default) preference.
 principal.value={user:{id:'user-b'}};await render();expect(document.documentElement.dataset.theme).toBe('light');
 principal.value={user:{id:'user-a'}};await render();expect(document.documentElement.dataset.theme).toBe('dark');
 await act(async()=>toggle().click());expect(readThemePreference('user-a')).toBe('light');
});
it('an unreadable or invalid stored preference falls back to light',async()=>{
 localStorage.setItem('buildlite.theme.user.user-a','neon');await render();expect(document.documentElement.dataset.theme).toBe('light');
});
