import {Capacitor} from '@capacitor/core';
import {Browser} from '@capacitor/browser';
if(Capacitor.isNativePlatform())document.addEventListener('click',async e=>{
 const a=e.target.closest('a[href]');if(!a)return;
 const u=new URL(a.href,location.href);
 if(u.origin===location.origin||!['https:','http:'].includes(u.protocol))return;
 e.preventDefault();
 try{await Browser.open({url:u.href})}catch{const status=document.getElementById('toast');status.textContent='Не удалось открыть ссылку. Проверь соединение.';status.hidden=false}
});
