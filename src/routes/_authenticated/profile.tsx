import {createFileRoute,Link} from "@tanstack/react-router";
import {useSuspenseQuery,useQueryClient} from "@tanstack/react-query";
import {useEffect,useRef,useState,type ChangeEvent,type FormEvent} from "react";
import {useFieldAutosave} from "@/hooks/use-field-autosave";
import {AutosaveStatus} from "@/components/autosave-status";
import {Save,Eye,Award} from "lucide-react";
import {AccountFrame} from "@/components/account-frame";
import {MemberAvatar} from "@/components/member-profiles";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {MarketSelect} from "@/components/market/market-select";
import {useAccountSession} from "@/components/account-session";
import {supabase} from "@/integrations/supabase/client";
import {memberProfileSchema} from "@/lib/member-profile-schema";
import {memberProfilesOptions,profileFavoritesOptions,uploadProfileImage} from "@/lib/member-profile-queries";
export const Route=createFileRoute("/_authenticated/profile")({head:()=>({meta:[{title:"Edit My Profile — The Reference Standard"},{name:"description",content:"Manage your TRS member picture, banner, bio, and favorites."},{property:"og:title",content:"Edit Your TRS Profile"},{property:"og:description",content:"Personal member profile settings at The Reference Standard."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex"}]}),loader:({context})=>Promise.all([context.queryClient.ensureQueryData(memberProfilesOptions),context.queryClient.ensureQueryData(profileFavoritesOptions)]),component:EditProfile});
function EditProfile(){const user=useAccountSession();const {data:profiles}=useSuspenseQuery(memberProfilesOptions);const {data:favorites}=useSuspenseQuery(profileFavoritesOptions);const profile=profiles.find(p=>p.user_id===user?.id);const client=useQueryClient();const [vendor,setVendor]=useState(profile?.favorite_vendor_id??"");const [product,setProduct]=useState(profile?.favorite_product_id??"");const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [status,setStatus]=useState("");
// A picture chosen here shows straight away from the member's own file, and stays on screen after saving;
// undefined means "show the saved one", null means "removed".
const [shown,setShown]=useState<{avatar?:string|null;banner?:string|null}>({});const made=useRef<string[]>([]);
useEffect(()=>()=>{for(const url of made.current)URL.revokeObjectURL(url);},[]);
function pick(kind:"avatar"|"banner"){return (e:ChangeEvent<HTMLInputElement>)=>{const file=e.currentTarget.files?.[0];if(!file){setShown(({[kind]:_gone,...rest})=>rest);return;}const url=URL.createObjectURL(file);made.current.push(url);setShown(now=>({...now,[kind]:url}));};}
const avatarUrl=shown.avatar===undefined?profile?.avatarUrl??null:shown.avatar,bannerUrl=shown.banner===undefined?profile?.bannerUrl??null:shown.banner;
const autosave=useFieldAutosave(async(key,value)=>{
 if(key!=="bio"||typeof value!=="string"||!user||!profile)return;
 const parsed=memberProfileSchema.shape.bio.safeParse(value);if(!parsed.success)throw new Error("Your bio must be under 2,000 characters.");
 const {data,error}=await supabase.from("member_profiles").update({bio:parsed.data}).eq("user_id",user.id).select("user_id").single();
 if(error||!data)throw new Error("Your bio could not be saved. Your typing is still here; leave the field again to retry.");
 await client.invalidateQueries({queryKey:["member-profiles"]});
});
async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();const element=e.currentTarget;await autosave.flush();if(!profile||!user)return;setError("");setStatus("");const form=new FormData(element);const parsed=memberProfileSchema.safeParse({bio:String(form.get("bio")??""),favoriteVendor:vendor,favoriteProduct:product});if(!parsed.success){setError("Check your bio and favorites.");return;}setBusy(true);const uploaded:string[]=[];try{
 let avatar=profile.avatar_path,banner=profile.banner_path;
 const af=form.get("avatar"),bf=form.get("banner");
 if(form.get("removeAvatar"))avatar=null;if(form.get("removeBanner"))banner=null;
 if(af instanceof File&&af.size){avatar=await uploadProfileImage(af,user.id);uploaded.push(avatar);}if(bf instanceof File&&bf.size){banner=await uploadProfileImage(bf,user.id);uploaded.push(banner);}
 const {error}=await supabase.from("member_profiles").update({bio:parsed.data.bio,avatar_path:avatar,banner_path:banner,favorite_vendor_id:vendor||null,favorite_product_id:product||null}).eq("user_id",user.id);if(error)throw error;
 const obsolete=[profile.avatar_path,profile.banner_path].filter((p):p is string=>Boolean(p)&&p!==avatar&&p!==banner);if(obsolete.length)await supabase.storage.from("member-profiles").remove(obsolete);
 const newAvatar=af instanceof File&&af.size>0,newBanner=bf instanceof File&&bf.size>0;
 setShown(now=>({...now,...(newAvatar?{}:avatar===null?{avatar:null}:{}),...(newBanner?{}:banner===null?{banner:null}:{})}));
 for(const field of element.querySelectorAll<HTMLInputElement>('input[type="file"],input[type="checkbox"]')){if(field.type==="file")field.value="";else field.checked=false;}
 await client.invalidateQueries({queryKey:["member-profiles"]});setStatus("Profile saved.");
}catch{if(uploaded.length)await supabase.storage.from("member-profiles").remove(uploaded);setError("Your profile could not be saved. Check the photos and try again.");}finally{setBusy(false);}}
if(!profile)return <AccountFrame signedIn><p className="p-10">Your profile could not be found.</p></AccountFrame>;
return <AccountFrame signedIn><main className="mx-auto max-w-3xl px-5 py-12"><div className="flex flex-wrap items-center justify-between gap-4"><h1 className="font-display text-4xl font-semibold">My profile.</h1><div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link to="/badges"><Award/>Badges</Link></Button><Button asChild variant="outline"><Link to="/members/$userId" params={{userId:profile.user_id}}><Eye/>View profile</Link></Button></div></div>
<form onSubmit={save} onBlur={autosave.onBlur} onChange={autosave.onChange} className="mt-8 space-y-7"><div className="h-40 overflow-hidden rounded-md bg-muted">{bannerUrl&&<img src={bannerUrl} alt="Your banner" className="h-full w-full object-cover"/>}</div><MemberAvatar profile={{...profile,avatarUrl}}/>
<div><label htmlFor="profileAvatar" className="text-sm">Profile picture</label><Input id="profileAvatar" name="avatar" type="file" onChange={pick("avatar")} accept="image/png,image/jpeg,image/webp,image/gif" className="mt-2"/>{profile.avatar_path&&<label className="mt-2 flex items-center gap-2 text-sm"><input name="removeAvatar" type="checkbox"/>Remove picture</label>}</div>
<div><label htmlFor="profileBanner" className="text-sm">Profile banner</label><Input id="profileBanner" name="banner" type="file" onChange={pick("banner")} accept="image/png,image/jpeg,image/webp,image/gif" className="mt-2"/>{profile.banner_path&&<label className="mt-2 flex items-center gap-2 text-sm"><input name="removeBanner" type="checkbox"/>Remove banner</label>}</div>
<div><label htmlFor="profileBio" className="text-sm">Bio</label><Textarea id="profileBio" name="bio" defaultValue={profile.bio} maxLength={2000} rows={5} className="mt-2"/></div>
<div className="grid gap-6 sm:grid-cols-2"><div><p className="mb-2 text-sm">Favorite vendor</p><MarketSelect label="Favorite vendor" value={vendor} onChange={setVendor} options={[{value:"",label:"None selected"},...favorites.vendors.map(v=>({value:v.id,label:v.name}))]}/></div><div><p className="mb-2 text-sm">Favorite product</p><MarketSelect label="Favorite product" value={product} onChange={setProduct} options={[{value:"",label:"None selected"},...favorites.products.map(p=>({value:p.id,label:p.name}))]}/></div></div>
<p className="text-xs text-muted-foreground">Your bio saves when you leave the field. Use Save profile for pictures and favorites.</p><AutosaveStatus status={autosave.status} error={autosave.error}/>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{status&&<p role="status" className="text-sm text-primary">{status}</p>}<Button type="submit" disabled={busy}><Save/>{busy?"Saving…":"Save profile"}</Button></form></main></AccountFrame>;}