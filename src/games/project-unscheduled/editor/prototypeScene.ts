/** Standalone admin interaction lab. Does not mount GameScene, generate maps, or write progression. */
import * as Phaser from "phaser";
import { TILE } from "../config";
import { buildAnimSpecs, sheetProblem, type CharacterDef } from "../characters";
import { Player } from "../entities/Player";
import { THEMES } from "../themes";
import { PropSystem } from "../dungeon/props";
import { tilesetData } from "../dungeon/tilemap";
import { colliderRect } from "../dungeon/colliders";
import { ANIMATED_ATLAS } from "../dungeon/animatedProps";
import { cellHash } from "../dungeon/autotile";
import { Cell } from "../dungeon/generator";
import { boundary, edgeDepth, floorAt, prototypeDungeon, WALL_CAP, WALL_HEIGHT } from "./prototypeLayout";
import type { TilesetPack } from "./tilesetPack";
import { reducedMotion } from "../fx";

export interface PrototypeInput { moveX:number; moveY:number; aimX:number; aimY:number; firing:boolean; debug:boolean }
export interface PrototypeAssets { character:string; propsImage:string; propsJson:string; animated?:{image:string;json:string} }
interface Options {
  pack: TilesetPack; assets: PrototypeAssets; input: PrototypeInput; character: CharacterDef;
  ready():void; failed(message:string):void; broken(count:number):void;
}
type Shot = { x:number; y:number; vx:number; vy:number; life:number; image:Phaser.GameObjects.Rectangle };
const ATLAS = "prototype.terrain";
const theme = THEMES.city;

export function createPrototypeGame(parent:HTMLElement, options:Options): Phaser.Game {
  const {pack,assets,input} = options;
  const def = options.character;
  if (!def.temporary || !/^character_\d{2}$/.test(def.id)) throw new Error("Choose a numbered playable character.");
  const dungeon = prototypeDungeon();
  const {edges,solids} = boundary(dungeon);
  const scene = new class extends Phaser.Scene {
    private player!: Player;
    private props!: PropSystem;
    private shadow!: Phaser.GameObjects.Ellipse;
    private debug!: Phaser.GameObjects.Graphics;
    private propShadows = new Map<Phaser.GameObjects.Sprite, Phaser.GameObjects.Ellipse>();
    private shots:Shot[] = [];
    private keys: Record<"w"|"a"|"s"|"d"|"up"|"down"|"left"|"right",Phaser.Input.Keyboard.Key> | undefined;
    private lastShot = 0;
    private count = 0;
    private ready = false;
    constructor(){ super("InteractionPrototype"); }
    preload(){
      this.load.image(ATLAS,"data:image/png;base64," + pack.imagePngBase64);
      this.load.spritesheet(def.sheet.key,assets.character,{frameWidth:def.sheet.frameWidth,frameHeight:def.sheet.frameHeight});
      this.load.atlas(theme.atlasKey,assets.propsImage,assets.propsJson);
      if (assets.animated) this.load.atlas(ANIMATED_ATLAS,assets.animated.image,assets.animated.json);
    }
    create(){
      try {
        for (const key of [ATLAS,def.sheet.key,theme.atlasKey]) {
          if (!this.textures.exists(key)) throw new Error("Required prototype artwork failed to load.");
          this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
        }
        if(this.textures.exists(ANIMATED_ATLAS)) this.textures.get(ANIMATED_ATLAS).setFilter(Phaser.Textures.FilterMode.NEAREST);
        const source = this.textures.get(def.sheet.key).getSourceImage();
        const problem = sheetProblem(def,source.width,source.height);
        if(problem) throw new Error(problem);
        for(const spec of buildAnimSpecs(def)) this.anims.create({key:spec.key,frames:this.anims.generateFrameNumbers(def.sheet.key,{start:spec.start,end:spec.end}),frameRate:spec.fps,repeat:spec.loop?-1:0});
        this.drawTerrain();
        const walls = this.physics.add.staticGroup();
        for(const {x,y} of solids) walls.add(this.add.zone((x+0.5)*TILE,(y+0.5)*TILE,TILE,TILE));
        const data = tilesetData(this,theme);
        for(const spawn of dungeon.props) {
          if(!data.props[spawn.name] || !this.textures.get(theme.atlasKey).has(spawn.name))
            throw new Error("Missing prototype prop: " + spawn.name);
        }
        this.props = new PropSystem(this,dungeon,theme,data.props);
        for(const p of this.props.props) {
          const c = colliderRect(p.def);
          this.propShadows.set(p.image,this.add.ellipse(p.image.x+c.x+c.w/2+4,p.image.y-p.def.size[1]+c.y+c.h/2+5,c.w+12,c.h+10,0x000000,0.32).setDepth(-3));
        }
        this.props.onBreak = () => {
          this.count++; options.broken(this.count);
          const remaining = new Set(this.props.props.map(p=>p.image));
          for(const [image,shadow] of this.propShadows) if(!remaining.has(image)){ shadow.destroy(); this.propShadows.delete(image); }
        };
        this.player = new Player(this,9.5*TILE,9.5*TILE,def);
        this.shadow = this.add.ellipse(this.player.x,this.player.y-3,34,14,0x000000,0.45).setDepth(-2);
        this.physics.add.collider(this.player,walls);
        this.physics.add.collider(this.player,this.props.solids);
        this.debug = this.add.graphics().setDepth(1000000).setVisible(false);
        this.keys = this.input.keyboard?.addKeys({w:"W",a:"A",s:"S",d:"D",up:"UP",down:"DOWN",left:"LEFT",right:"RIGHT"}) as typeof this.keys;
        this.cameras.main.startFollow(this.player,true,0.12,0.12);
        this.fit();
        this.scale.on("resize",this.fit,this);
        this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>this.scale.off("resize",this.fit,this));
        this.ready=true; options.ready();
      } catch(e){ options.failed(e instanceof Error?e.message:"Prototype failed."); }
    }
    private fit(){
      // Target 14 tiles vertically in landscape; portrait is a narrower following camera.
      const zoom=Phaser.Math.Clamp(this.scale.height/(TILE*14),0.25,2);
      this.cameras.main.setZoom(zoom);
    }
    private drawTerrain(){
      const texture=this.textures.get(ATLAS), cols=pack.width/TILE;
      const frame=(name:string, tile:string, ox=0,oy=0,w=TILE,h=TILE)=>{
        const index=pack.tileset.tiles[tile]?.gridIndex;
        if(index===undefined) throw new Error("Missing terrain tile " + tile);
        texture.add(name,0,index%cols*TILE+ox,Math.floor(index/cols)*TILE+oy,w,h);
      };
      for(const floor of pack.tileset.floorVariants) frame(floor,floor);
      frame("cap","wall_top_15",0,0,TILE,WALL_CAP);
      frame("face","wall_face_0",0,TILE-WALL_HEIGHT,TILE,WALL_HEIGHT);
      frame("side","wall_top_15",0,0,WALL_CAP,TILE);
      frame("corner","wall_top_15",0,0,WALL_CAP,WALL_CAP);
      frame("shadowN","floor_shadow_N");
      frame("shadowW","floor_shadow_W");
      const stamp=(x:number,y:number,name:string,depth:number)=>this.add.image(x,y,ATLAS,name).setOrigin(0).setDepth(depth);
      const floors=pack.tileset.floorVariants.filter(n=>/^floor_\d+$/.test(n));
      const rares=pack.tileset.floorVariants.filter(n=>!floors.includes(n));
      for(let y=0;y<dungeon.height;y++) for(let x=0;x<dungeon.width;x++) {
        if(dungeon.cells[y]?.[x]!==Cell.Floor) continue;
        const roll=cellHash(x,y,42), list=roll<0.07&&rares.length?rares:floors;
        stamp(x*TILE,y*TILE,list[Math.floor(cellHash(y,x,71)*list.length)]??"floor_0",-10);
      }
      const joins = new Map<string,{x:number;y:number}>();
      for(const edge of edges){
        const x=edge.x*TILE,y=edge.y*TILE, depth=edgeDepth(edge);
        if(edge.side==="N"){
          stamp(x,y-WALL_HEIGHT-WALL_CAP,"cap",depth-0.1);
          stamp(x,y-WALL_HEIGHT,"face",depth);
          stamp(x,y,"shadowN",-6);
        } else if(edge.side==="S"){
          // This cap extends over the floor: the player's feet may be covered
          // but the physics wall still starts outside the walkable cell.
          stamp(x,y+TILE-WALL_HEIGHT,"cap",depth+WALL_CAP+0.1);
          stamp(x,y+TILE-WALL_HEIGHT+WALL_CAP,"face",depth+WALL_CAP);
        } else {
          const sideX=edge.side==="W"?x-WALL_CAP:x+TILE;
          stamp(sideX,y-WALL_HEIGHT,"side",depth);
          if(edge.side==="W") stamp(x,y,"shadowW",-6);
          for(const vy of [y,y+TILE]) joins.set(sideX+","+vy,{x:sideX,y:vy});
        }
      }
      // A single matching cap at genuine turns, not one at every straight seam.
      const horizontals=new Map<string,"N"|"S">();
      for(const e of edges){
        if(e.side!=="N"&&e.side!=="S") continue;
        const y=(e.y+(e.side==="S"?1:0))*TILE;
        for(const x of [e.x*TILE,(e.x+1)*TILE]) horizontals.set(x+","+y,e.side);
      }
      for(const j of joins.values()){
        const side=horizontals.get(j.x+","+j.y)??horizontals.get((j.x+WALL_CAP)+","+j.y);
        if(side) stamp(j.x,j.y-WALL_HEIGHT-(side==="N"?WALL_CAP:0),"corner",j.y+(side==="S"?WALL_CAP:0)+0.2);
      }
      // Two subdued contact-lit safety lamps, independent of the wall texture.
      for(const x of [5.5*TILE,12.5*TILE]){
        const y=2*TILE-8;
        for(const [radius,alpha] of [[94,0.025],[66,0.04],[38,0.07]] as const)
          this.add.circle(x,y+30,radius,0xe9ac52,alpha).setDepth(-5);
        this.add.rectangle(x,y,20,24,0x22262a).setDepth(y+3);
        this.add.rectangle(x,y,12,16,0xeaab52).setDepth(y+4);
        this.add.rectangle(x,y-2,6,8,0xffe3a0).setDepth(y+5);
      }
    }
    private shoot(now:number,ax:number,ay:number){
      if(now-this.lastShot<175 || this.shots.length>=40) return;
      this.lastShot=now;
      const x=this.player.x+ax*18,y=this.player.y+ay*12;
      const image=this.add.rectangle(x,y-18,10,6,0xffdf78).setDepth(y).setRotation(Math.atan2(ay,ax));
      this.shots.push({x,y,vx:ax*620,vy:ay*620,life:1100,image});
    }
    private moveShots(delta:number){
      this.shots=this.shots.filter(s=>{
        s.life-=delta;
        const seconds=delta/1000, steps=Math.max(1,Math.ceil(Math.hypot(s.vx,s.vy)*seconds/8));
        for(let i=0;i<steps&&s.life>0;i++){
          s.x+=s.vx*seconds/steps; s.y+=s.vy*seconds/steps;
          if(!floorAt(dungeon,s.x,s.y)){s.life=0;break;}
          // Ground-plane hitbox, not the entire visible sprite or transparent frame.
          const hit=this.props.props.find(p=>{
            if(!p.def.blocksBullets) return false;
            const c=colliderRect(p.def), x=p.image.x+c.x,y=p.image.y-p.def.size[1]+c.y;
            return s.x>=x&&s.x<=x+c.w&&s.y>=y&&s.y<=y+c.h;
          });
          if(hit){this.props.damage(hit,1);s.life=0;break;}
        }
        if(s.life<=0){s.image.destroy();return false;}
        s.image.setPosition(s.x,s.y-18).setDepth(s.y);return true;
      });
    }
    override update(now:number,delta:number){
      if(!this.ready) return;
      const k=this.keys, pressed=(key:keyof NonNullable<typeof k>)=>k?.[key]?.isDown?1:0;
      const mx=input.moveX+pressed("d")-pressed("a"), my=input.moveY+pressed("s")-pressed("w");
      const ax=input.aimX+pressed("right")-pressed("left"), ay=input.aimY+pressed("down")-pressed("up");
      const shooting=input.firing||!!(pressed("up")||pressed("down")||pressed("left")||pressed("right"));
      const len=Math.hypot(ax,ay);
      const aim=shooting&&len>0.01?Math.atan2(ay,ax):undefined;
      this.player.step(now,Math.min(delta,50),mx,my,aim);
      this.shadow.setPosition(this.player.x+3,this.player.y-3);
      if(aim!==undefined) this.shoot(now,Math.cos(aim),Math.sin(aim));
      this.moveShots(Math.min(delta,50));
      if(!reducedMotion()) this.cameras.main.setFollowOffset(-mx*22,-my*22);
      this.debug.setVisible(input.debug);
      if(input.debug){
        this.debug.clear().fillStyle(0xff5151,0.14).lineStyle(1,0xff7575,0.8);
        for(const p of solids) this.debug.fillRect(p.x*TILE,p.y*TILE,TILE,TILE);
        for(const p of this.props.props){
          const c=colliderRect(p.def),x=p.image.x+c.x,y=p.image.y-p.def.size[1]+c.y;
          this.debug.strokeRect(x,y,c.w,c.h).fillRect(x,y,c.w,c.h);
          this.debug.fillStyle(0x74f7dc,1).fillCircle(p.image.x+p.image.displayWidth/2,p.image.y,3).fillStyle(0xff5151,0.14);
        }
        const body=this.player.body as Phaser.Physics.Arcade.Body;
        this.debug.strokeRect(body.x,body.y,body.width,body.height).fillStyle(0x74f7dc,1).fillCircle(this.player.x,this.player.y,3);
      }
    }
  }();
  const game=new Phaser.Game({type:Phaser.AUTO,parent,backgroundColor:"#000000",pixelArt:true,roundPixels:true,
    scale:{mode:Phaser.Scale.RESIZE,width:"100%",height:"100%"},physics:{default:"arcade",arcade:{gravity:{x:0,y:0}}},
    loader:{imageLoadType:"HTMLImageElement",crossOrigin:"anonymous"},banner:false,audio:{noAudio:true},scene:[scene]});
  const observer=new ResizeObserver(()=>{
    const {clientWidth:w,clientHeight:h}=parent;
    if(w>0&&h>0&&(game.scale.width!==w||game.scale.height!==h)) game.scale.resize(w,h);
  });
  observer.observe(parent);
  game.events.once(Phaser.Core.Events.DESTROY,()=>observer.disconnect());
  return game;
}
