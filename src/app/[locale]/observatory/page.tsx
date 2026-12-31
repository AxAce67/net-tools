import Observatory from '@/components/Observatory';
import {pageMetadata} from '@/i18n/metadata';
import {pageLocale} from '@/i18n/pageLocale';
export async function generateMetadata({params}:{params:Promise<{locale:string}>}){
 const l=await pageLocale(params);
 return pageMetadata(l,'/observatory',l==='ja'?'インターネット観測':'Internet observatory',l==='ja'?'大阪・フェニックス・シンガポールの通信品質、DNS、NTP、主要サイトの応答を5分ごとに記録します。':'Latency, DNS, clock offsets and website availability from three regions.');
}
export default function Page(){return <Observatory/>}
