import {P as P0} from "./starship16-part0.js";
import {P as P1} from "./starship16-part1.js";
import {P as P2} from "./starship16-part2.js";
import {P as P3} from "./starship16-part3.js";
import {P as P4} from "./starship16-part4.js";
export async function onRequest() {
  const bin=atob(P0+P1+P2+P3+P4);
  const bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  return new Response(bytes,{headers:{"Content-Type":"video/mp4","Cache-Control":"public, max-age=86400"}});
}
