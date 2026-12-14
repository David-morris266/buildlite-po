import {useBuildLitePrincipal} from '../auth/BuildLiteAuthProvider';
import {useThemePreference} from './themePreference';

// One control: shows the current theme and switches to the other. The choice is saved for this user.
export default function ThemeToggle({collapsed=false}){
 const principal=useBuildLitePrincipal();
 const [theme,setTheme]=useThemePreference(principal?.user?.id||null);
 const next=theme==='light'?'dark':'light';
 const label=`Switch to ${next} theme`;
 return <button type="button" className="app-theme-toggle" aria-label={label} title={label} aria-pressed={theme==='dark'} onClick={()=>setTheme(next)}>
  <span aria-hidden="true">{theme==='light'?'☾':'☀'}</span>{collapsed?null:<span>{theme==='light'?'Dark theme':'Light theme'}</span>}
 </button>;
}
