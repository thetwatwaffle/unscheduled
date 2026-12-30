import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { UserRound, UserPlus, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAccountSession } from "./account-session";
import { MemberBadges } from "./member-badges";
import { memberProfilesOptions } from "@/lib/member-profile-queries";
export type MemberProfile = Awaited<ReturnType<NonNullable<typeof memberProfilesOptions.queryFn>>>[number];
export function MemberAvatar({profile,large=false}:{profile:MemberProfile;large?:boolean}) {
 return <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted ${large?"h-28 w-28":"h-16 w-16"}`}>
  {profile.avatarUrl?<img src={profile.avatarUrl} alt={`${profile.display_name}'s profile picture`} className="h-full w-full object-cover"/>:<UserRound className={large?"h-10 w-10 text-muted-foreground":"h-6 w-6 text-muted-foreground"}/>}</div>;
}
export function MemberStatus({online}:{online:boolean}) {return <p className={`flex items-center gap-2 text-xs ${online?"text-primary":"text-muted-foreground"}`}><span className={`h-2 w-2 rounded-full ${online?"bg-primary":"bg-muted-foreground"}`}/>{online?"Active now":"Offline"}</p>;}
export function FriendButton({userId,name,friends}:{userId:string;name:string;friends:string[]}) {
 const user=useAccountSession(); const client=useQueryClient();const [busy,setBusy]=useState(false);const [error,setError]=useState("");const added=friends.includes(userId);
 if(!user||user.id===userId)return null;
 async function toggle(){if(!user)return;setBusy(true);setError("");try{
 const {error}=added?await supabase.from("member_friends").delete().eq("owner_id",user.id).eq("friend_id",userId):await supabase.from("member_friends").insert({owner_id:user.id,friend_id:userId});
 if(error)throw error;await client.invalidateQueries({queryKey:["private-friends"]});
 }catch{setError("Could not update friends.");}finally{setBusy(false);}}
 return <div><Button variant="outline" size="sm" disabled={busy} onClick={toggle} aria-label={`${added?"Remove friend":"Add friend"} ${name}`}>{added?<UserMinus/>:<UserPlus/>}{added?"Remove friend":"Add friend"}</Button>{error&&<p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}</div>;
}
export function MemberTile({profile,friends}:{profile:MemberProfile;friends:string[]}) {return <li className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5">
 <Link to="/members/$userId" params={{userId:profile.user_id}} className="flex items-center gap-4"><MemberAvatar profile={profile}/><div className="min-w-0"><p className="break-words font-display text-lg font-medium">{profile.display_name}<MemberBadges userId={profile.user_id} /></p><div className="mt-2"><MemberStatus online={profile.online}/></div></div></Link>
 {profile.bio&&<p className="line-clamp-2 break-words text-sm text-muted-foreground">{profile.bio}</p>}<div className="mt-auto"><FriendButton userId={profile.user_id} name={profile.display_name} friends={friends}/></div></li>;}