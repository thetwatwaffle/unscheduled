import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode, ComponentType } from "react";

const state = vi.hoisted(() => ({ drafts: {} as Record<string, Record<string, unknown>>, writes: [] as {table:string; value:Record<string, unknown>}[], fail: false, rpc: vi.fn(), updateUser: vi.fn(), changeUsername: vi.fn(), invalidate: vi.fn(async () => {}), bio:"Original bio" }));
const userId = "10000000-0000-4000-8000-000000000001";
const vendorId = "20000000-0000-4000-8000-000000000001";
const store = {id:vendorId,user_id:userId,name:"Test store",bio:"Store bio",slogan:"Slogan",payment_methods:["XMR"],contacts:[],shipping_cents:500,avatar_url:null,imageUrl:null,owners:[],products:[]};
vi.mock("@tanstack/react-router", () => ({createFileRoute: () => (options:unknown) => ({options}), Link: ({children}: {children:ReactNode}) => <a>{children}</a>}));
vi.mock("@tanstack/react-start", async importOriginal => ({...await importOriginal<typeof import("@tanstack/react-start")>(),useServerFn: (fn:unknown) => fn}));
vi.mock("@/lib/accounts.functions", () => ({changeMyUsername:state.changeUsername}));
vi.mock("@/components/account-frame", () => ({AccountFrame:({children}:{children:ReactNode}) => <>{children}</>}));
vi.mock("@/components/account-session", () => ({useAccountSession: () => ({id:"10000000-0000-4000-8000-000000000001"})}));
vi.mock("@/components/member-profiles", () => ({MemberAvatar:() => null}));
vi.mock("@/components/device-safety", () => ({DeviceSafetySettings:() => null}));
vi.mock("@/components/pgp-settings", () => ({PgpSettings:() => null}));
vi.mock("@/components/push-notification-settings", () => ({PushNotificationSettings:() => null}));
vi.mock("@/components/market/store-referrals", () => ({StoreReferralsForm:() => null, StoreReferralsView:() => null}));
vi.mock("@/components/market/store-events", () => ({StoreEventsForm:() => null, StoreEventsView:() => null}));
vi.mock("@tanstack/react-query", async importOriginal => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {...actual, useQueryClient:() => ({invalidateQueries:state.invalidate,setQueryData:vi.fn()}), useQuery:() => ({data:undefined}), useSuspenseQuery: (options:{queryKey:unknown[]}) => {
    const key=options.queryKey;
    if(key[0]==="form-drafts")return {data:state.drafts[String(key[2])] ?? {}};
    if(key[0]==="my-account")return {data:{id:userId,email:"",pendingEmail:"",profile:{username:"member",display_name:"Member",username_change_count:0},isAdmin:false,canModerate:false}};
    if(key[0]==="member-profiles")return {data:[{user_id:userId,bio:state.bio,avatar_path:null,banner_path:null,avatarUrl:null,bannerUrl:null,favorite_vendor_id:null,favorite_product_id:null}]};
    if(key[0]==="profile-favorites")return {data:{vendors:[],products:[]}};
    if(key[1]==="my-store")return {data:store};
    if(key[1]==="categories")return {data:{categories:[],subcategories:[]}};
    if(key[1]==="store-policies")return {data:{harm:{},terms:{},status:"missing",reviewNote:"",exemptionNote:""}};
    throw new Error(`Unhandled query ${JSON.stringify(key)}`);
  }};
});
vi.mock("@/integrations/supabase/client", () => ({supabase:{auth:{updateUser:state.updateUser},rpc:state.rpc,from:(table:string) => {
  let value:Record<string,unknown>={}, mode="", filters:Record<string,unknown>={};
  const result=() => {
    if(state.fail)return {data:null,error:{message:"Offline"}};
    if(mode==="upsert") { const key=String(value["form_key"]);state.drafts[key] ??= {};state.drafts[key]![String(value["field_key"])]=value["value"]; }
    if(mode==="delete") {const key=String(filters["form_key"]);const field=filters["field_key"];if(field)delete state.drafts[key]?.[String(field)];else delete state.drafts[key];}
    if(mode==="update"&&table==="member_profiles")state.bio=String(value["bio"]);
    if(mode==="update"||mode==="insert")state.writes.push({table,value});
    return {data:{id:vendorId,user_id:userId,field_key:value["field_key"]},error:null};
  };
  const chain={upsert:(v:Record<string,unknown>) => {mode="upsert";value=v;return chain;},update:(v:Record<string,unknown>)=>{mode="update";value=v;return chain;},insert:(v:Record<string,unknown>)=>{mode="insert";value=v;return chain;},delete:()=>{mode="delete";return chain;},eq:(key:string,v:unknown)=>{filters[key]=v;return chain;},select:()=>chain,single:async()=>result(),then:(resolve:(v:unknown)=>void)=>Promise.resolve(result()).then(resolve)};
  return chain;
}}}));
import { Route as ProfileRoute } from "@/routes/_authenticated/profile";
import { Route as AccountRoute } from "@/routes/_authenticated/account";
import { Route as VendorRoute } from "@/routes/_authenticated/vendor";
const Profile = ProfileRoute.options.component as ComponentType;
const Account = AccountRoute.options.component as ComponentType;
const Vendor = VendorRoute.options.component as ComponentType;
beforeEach(() => {state.drafts={};state.writes=[];state.fail=false;state.bio="Original bio";state.rpc.mockReset();state.updateUser.mockReset();state.changeUsername.mockReset();state.invalidate.mockClear();});
afterEach(cleanup);
function edit(label:string,value:string) {const field=screen.getByLabelText(label,{exact:true});fireEvent.change(field,{target:{value}});fireEvent.blur(field);return field;}
describe("autosave editing screens", () => {
  it("saves the member bio on blur and restores it after reopening",async()=>{
    const view=render(<Profile/>);edit("Bio","Updated profile");await waitFor(()=>expect(state.bio).toBe("Updated profile"));
    view.unmount();render(<Profile/>);expect(screen.getByLabelText("Bio")).toHaveValue("Updated profile");
  });
  it("restores account drafts without changing username or requesting an email change",async()=>{
    const view=render(<Account/>);edit("New login username","new-name");edit("Add your email address","member@example.com");
    await waitFor(()=>expect(state.drafts["account"]).toEqual({username:"new-name",email:"member@example.com"}));
    expect(state.changeUsername).not.toHaveBeenCalled();expect(state.updateUser).not.toHaveBeenCalled();
    view.unmount();render(<Account/>);expect(screen.getByLabelText("New login username")).toHaveValue("new-name");expect(screen.getByLabelText("Add your email address")).toHaveValue("member@example.com");
  });
  it("applies a username only after its explicit confirmation and clears that draft", async () => {
    state.changeUsername.mockResolvedValue({success:true,username:"confirmed-name"});
    render(<Account/>); edit("New login username", "confirmed-name");
    await waitFor(() => expect(state.drafts["account"]?.["username"]).toBe("confirmed-name"));
    fireEvent.click(screen.getByRole("button", {name:"Save login username"}));
    await waitFor(() => expect(state.changeUsername).toHaveBeenCalledWith({data:{username:"confirmed-name"}}));
    await waitFor(() => expect(state.drafts["account"]?.["username"]).toBeUndefined());
  });
  it("keeps passwords out of account autosave", async () => {
    render(<Account/>); edit("New password", "NotAnAutosavedPassword");
    await Promise.resolve(); expect(state.drafts).toEqual({}); expect(state.updateUser).not.toHaveBeenCalled();
  });
  it("saves only the store field being edited without saving pictures or resetting other typing",async()=>{
    render(<Vendor/>);const bio=screen.getByLabelText("Short bio");fireEvent.change(bio,{target:{value:"Still typing here"}});
    edit("Store name","New store");await waitFor(()=>expect(state.writes).toContainEqual({table:"vendors",value:{name:"New store"}}));
    expect(bio).toHaveValue("Still typing here");expect(state.writes).toHaveLength(1);
    edit("Store slogan","New slogan");await waitFor(()=>expect(state.writes).toContainEqual({table:"vendors",value:{slogan:"New slogan"}}));
  });
  it("retains invalid shipping privately and does not change the live shipping charge",async()=>{
    const view=render(<Vendor/>);edit("Shipping cost per order (USD)","not finished");
    await screen.findByText("Shipping draft saved. Enter a dollar amount, like 5.00, before it can be applied.");expect(state.writes).toEqual([]);
    view.unmount();render(<Vendor/>);expect(screen.getByLabelText("Shipping cost per order (USD)")).toHaveValue("not finished");
  });
  it("autosaves store payment address typing as contacts", async () => {
    render(<Vendor/>); edit("BTC wallet", "test-address");
    await waitFor(() => expect(state.writes).toContainEqual({table:"vendors",value:{contacts:[{type:"BTC wallet",value:"test-address"}]}}));
  });
  it("retains an incomplete new listing and its price draft without creating a product",async()=>{
    const view=render(<Vendor/>);fireEvent.click(screen.getByRole("button",{name:"New listing"}));
    edit("Product name","Unfinished product");edit("Size 1 price","12.");
    await waitFor(()=>expect(state.drafts[`listing:${vendorId}:new`]?.["listing"]).toMatchObject({name:"Unfinished product",options:[{label:"",price:"12."}]}));
    expect(state.writes).toEqual([]);view.unmount();render(<Vendor/>);fireEvent.click(screen.getByRole("button",{name:"New listing"}));
    expect(screen.getByLabelText("Product name")).toHaveValue("Unfinished product");expect(screen.getByLabelText("Size 1 price")).toHaveValue("12.");
  });
  it("preserves an incomplete policy answer without publishing or sending an exemption request",async()=>{
    const view=render(<Vendor/>);const field=screen.getByLabelText("How can customers use these products more safely?",{exact:false});fireEvent.change(field,{target:{value:"Use carefully"}});fireEvent.blur(field);
    await waitFor(()=>expect(state.drafts[`policies:${vendorId}`]?.["policies"]).toMatchObject({harm:{safe_use:"Use carefully"}}));
    expect(state.rpc).not.toHaveBeenCalled();view.unmount();render(<Vendor/>);expect(screen.getByLabelText("How can customers use these products more safely?",{exact:false})).toHaveValue("Use carefully");
  });
});