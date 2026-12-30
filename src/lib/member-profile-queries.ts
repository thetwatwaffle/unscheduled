import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { preparePicture } from "@/lib/picture-shrink";
import { withNameCards } from "@/lib/member-name-cards";
export const memberProfilesOptions = queryOptions({ queryKey: ["member-profiles"], refetchInterval: 30_000, queryFn: async () => {
  let profiles: import("@/integrations/supabase/types").Database["public"]["Tables"]["member_profiles"]["Row"][] = [];
  for(let offset=0;;offset+=500) {
    const {data,error}=await supabase.from("member_profiles").select("*").order("display_name").range(offset,offset+499);
    if(error) throw new Error("Member profiles could not be loaded.");
    profiles.push(...data); if(data.length<500) break;
  }
  // Empty for members who can open the directory; names and pictures only for those who cannot.
  const {data:cards,error:cardsError}=await supabase.rpc("member_name_cards");
  if(cardsError) throw new Error("Member profiles could not be loaded.");
  profiles=withNameCards(profiles,cards??[]);
  const {data:online,error}=await supabase.rpc("online_members");
  if(error) throw new Error("Member status could not be loaded.");
  const paths=[...new Set(profiles.flatMap(p=>[p.avatar_path,p.banner_path]).filter((p):p is string=>Boolean(p)))];
  const urls=new Map<string,string>();
  for(let i=0;i<paths.length;i+=100) {
    const {data}=await supabase.storage.from("member-profiles").createSignedUrls(paths.slice(i,i+100),300);
    for(const item of data??[]) if(item.path&&item.signedUrl&&!item.error) urls.set(item.path,item.signedUrl);
  }
  return profiles.map(p=>({...p,online:(online??[]).some(o=>o.user_id===p.user_id),avatarUrl:p.avatar_path?urls.get(p.avatar_path)??null:null,bannerUrl:p.banner_path?urls.get(p.banner_path)??null:null}));
}});
export const friendsOptions=queryOptions({queryKey:["private-friends"],queryFn:async()=>{
 const {data,error}=await supabase.from("member_friends").select("friend_id");if(error)throw new Error("Friends could not be loaded.");return data.map(f=>f.friend_id);
}});
export const profileFavoritesOptions=queryOptions({queryKey:["profile-favorites"],queryFn:async()=>{
 const {data:vendors,error}=await supabase.from("vendors").select("id,name").order("name"); if(error)throw new Error("Vendors could not be loaded.");
 const products:{id:string;name:string}[]=[];
 for(let offset=0;;offset+=500){const {data,error}=await supabase.from("products").select("id,name").order("name").range(offset,offset+499);if(error)throw new Error("Products could not be loaded.");products.push(...data);if(data.length<500)break;}
 return {vendors,products};
}});
export async function uploadProfileImage(file:File,userId:string) {
 const ready=await preparePicture(file);
 const path=`${userId}/${crypto.randomUUID()}.${ready.extension}`;
 const {error}=await supabase.storage.from("member-profiles").upload(path,ready.blob,{contentType:ready.type});if(error)throw new Error("The photo could not be uploaded.");return path;
}
