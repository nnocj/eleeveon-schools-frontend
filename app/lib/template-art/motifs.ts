import {type ArtId,type Decoration,validateDecoration} from "./design-style";
export type Motif={id:ArtId;name:string;collection:string;meaning:string;translation?:string;origin?:string;source?:string;art:string};
const p=(d:string,fill=false,width=4)=>'<path d="'+d+'" '+(fill?'fill="currentColor" stroke="none"':'fill="none" stroke="currentColor" stroke-width="'+width+'" stroke-linecap="round" stroke-linejoin="round"')+'/>';
const c=(x:number,y:number,r:number,fill=false,w=4)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" '+(fill?'fill="currentColor"':'fill="none" stroke="currentColor" stroke-width="'+w+'"')+'/>';
const ellipse=(x:number,y:number,rx:number,ry:number,angle=0,fill=false)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" transform="rotate('+angle+' '+x+' '+y+')" '+(fill?'fill="currentColor"':'fill="none" stroke="currentColor" stroke-width="4"')+'/>';
const g=(art:string,t:string)=>'<g transform="'+t+'">'+art+'</g>';
const repeat=(n:number,fn:(i:number)=>string)=>Array.from({length:n},(_,i)=>fn(i)).join("");
const radial=(n:number,a:string)=>repeat(n,i=>g(a,'rotate('+i*360/n+' 50 50)'));
const mirror=(a:string)=>a+g(a,'translate(100 0) scale(-1 1)');
const heart=p("M50 85C39 72 13 47 13 30C13 10 40 9 50 29C60 9 87 10 87 30C87 47 61 72 50 85Z",false,7);
const spiral=p("M18 0 A18 18 0 1 0 -18 0 A12 12 0 1 0 6 0 A6 6 0 1 0 -6 0",false,4.5);
const corner=p("M5 91C9 61 36 63 34 40C33 23 12 24 14 39C16 51 40 42 40 22C40 3 63 2 64 19C65 36 44 40 47 24M5 5Q50 6 94 5M5 5Q6 50 5 94M5 68Q18 54 15 52M68 5Q54 18 52 15",false,2.8);
const flower=radial(8,ellipse(50,24,9,20,0,true))+c(50,50,10,false,3);
const leaf=p("M50 53Q22 45 25 21Q50 21 50 53Q78 45 75 21Q50 21 50 53",true);
const knot=radial(4,p("M50 54L50 24C50 5 74 7 74 23C74 36 55 37 43 37L23 37",false,6));
const ad=(id:ArtId,name:string,translation:string,meaning:string,art:string):Motif=>({id,name,translation,meaning,collection:"Adinkra",art});
const ornament=(id:ArtId,name:string,collection:string,meaning:string,art:string):Motif=>({id,name,collection,meaning,art});
// Original simplified vector interpretations of traditional Akan forms. Names and
// meanings cross-checked against CSDT Adinkra Symbols, UNCTAD Ghana symbols and
// Adinkra Symbols & Meanings (see the collection's source links in the designer).
const cultural=(id:ArtId,name:string,collection:string,origin:string,meaning:string,source:string,art:string):Motif=>({id,name,collection,origin,meaning,source,art});
const adireRef="https://www.vam.ac.uk/articles/adire-tied-and-dyed-indigo-textiles";
const bogolanRef="https://www.metmuseum.org/art/collection/search/642873";
const ndebeleRef="https://africa.si.edu/collection/object/nmafa_83-12-51";
const rwRef="https://artsandculture.google.com/story/decorative-patterns-expression-of-exquisite-craftsmanship/0QWhIOFaxedDZw";
const amazighRef="https://mia.org.qa/en/calendar/splendours-of-the-atlas/about-the-galleries/";
export const MOTIFS:readonly Motif[]=[
 ad("adinkrahene","Adinkrahene","Chief of Adinkra symbols","Greatness, leadership and charisma.",[38,26,14].map(r=>c(50,50,r,false,6)).join("")),
 ad("akoma","Akoma","Heart","Patience and tolerance.",heart),
 ad("sankofa-bird","Sankofa · bird","Return and retrieve","Remember and learn from the past.",p("M63 28Q48 10 37 20Q24 34 45 43Q49 47 52 45Q35 47 23 32Q13 50 22 70Q40 96 69 76Q79 67 79 43Q63 60 44 56Q28 51 30 42Q38 49 54 42Q70 34 63 28Z",true)+p("M44 78V88L36 94M44 88L48 94M64 76V88L57 94M64 88L71 93",false,3)+c(54,26,2,true)),
 ad("sankofa-heart","Sankofa · heart","Return and retrieve","Learning from the past; the heart-shaped variation.",mirror(p("M50 25C41 8 14 4 12 25C9 45 33 65 50 77M23 23C33 11 42 30 32 32C22 33 22 24 28 23M50 77Q25 92 39 85L50 94",false,5))),
 ad("aya","Aya","Fern","Resilience and resourcefulness.",p("M50 6V94",false,4)+repeat(6,i=>{const y=15+i*12,k=13+i*2;return mirror(p("M50 "+(y+8)+"Q"+(50-k)+" "+(y+4)+" "+(50-k)+" "+y+"Q"+(50-k)+" "+(y-7)+" "+(50-k+7)+" "+(y-5)+"Q47 "+(y+1)+" 50 "+(y+8),true));})),
 ad("dwennimmen","Dwennimmen","Ram's horns","Humility alongside strength.",g(spiral,"translate(28 27)")+g(spiral,"translate(72 27) scale(-1 1)")+g(spiral,"translate(28 73) scale(1 -1)")+g(spiral,"translate(72 73) scale(-1 -1)")+p("M9 50H91",false,5)),
 ad("ananse-ntontan","Ananse Ntontan","Spider's web","Wisdom, imagination and creativity.",radial(8,p("M45 38L40 8Q50 3 60 8L55 38Z",true))+c(50,50,11,false,6)),
 ad("gye-nyame","Gye Nyame","Except for God","Supremacy of God.",p("M36 9Q10 24 14 59Q15 78 33 91Q16 62 28 38Q33 29 46 27L42 18Z M64 91Q90 76 86 41Q85 22 67 9Q84 38 72 62Q67 71 54 73L58 82Z",true)+p("M43 10Q53 2 62 12L58 24Q76 23 70 33Q63 42 47 35Q42 39 53 45Q73 38 67 52Q61 60 42 52Q34 57 47 66Q66 58 61 72Q55 79 44 72L51 89Q39 99 31 88L35 75Q17 74 25 63Q29 57 41 61Q49 56 35 47Q23 53 24 40Q28 32 45 41Q51 36 37 28Q23 31 30 21Q37 14 46 20Z",true)),
 ad("nkyinkyim","Nkyinkyim","Twisting","Initiative, flexibility and dynamism.",p("M15 12H85V24H29V36H85V48H29V60H85V91H73V72H61V91H49V72H37V91H25V72H15V48H71V36H15Z",true)),
 ad("akoma-ntoso","Akoma Ntoso","Linked hearts","Understanding and agreement.",radial(4,p("M50 57C42 44 24 38 26 24C28 11 44 12 50 25C56 12 72 11 74 24C76 38 58 44 50 57Z",false,5))),
 ad("mpatapo","Mpatapo","Knot of reconciliation","Peace and reconciliation.",knot),
 ad("mate-masie","Mate Masie","What I hear, I retain","Wisdom, learning and discretion.",radial(4,g(p("M50 50C15 55 4 25 20 14C36 2 49 19 40 29C30 41 18 32 24 24",false,6),"rotate(0 50 50)"))),
 ad("nyansapo","Nyansapo","Wisdom knot","Ingenuity, patience and wise judgement.",p("M35 12Q18 31 35 46L66 73Q81 90 65 90Q47 90 47 72V27Q47 10 63 10Q82 11 66 28L35 55Q18 70 35 89M24 31H76M24 69H76",false,6)),
 ad("nsoromma","Nsoromma","Star / child of the heavens","Faith and reliance on a supreme being.",radial(8,p("M42 39L50 4L58 39Z",true))+c(50,50,15,false,5)),
 ad("hwemudua","Hwehwemudua","Measuring rod","High standards, excellence and careful examination.",p("M12 16H88V28H73V48H61V28H39V48H27V28H12ZM44 28H56V75H79V87H21V75H44Z",true)),
 ad("duafe","Duafe","Wooden comb","Beauty, care and cleanliness.",ellipse(50,18,18,10,0,true)+ellipse(50,18,10,5)+p("M15 37Q50 28 85 37V48H15Z",true)+repeat(6,i=>p("M"+(19+i*12)+" 45V89",false,6))),
 ad("eban","Eban","Fence","Love, safety and protection.",radial(4,p("M50 4L70 24L57 37L70 50L57 63L43 49L30 62L17 49L30 36L17 23L30 10L43 23Z",true))),
 ad("fihankra","Fihankra","House or compound","Safety and security.",p("M12 12H88V88H12ZM27 27H73V73H27Z",false,5)+p("M12 12L28 28M88 12L72 28M12 88L28 72M88 88L72 72",false,7)),
 ad("denkyem","Denkyem","Crocodile","Adaptability.",ellipse(50,49,11,27,0,true)+p("M45 25L40 10L50 3L60 10L55 25M46 74Q45 86 33 97Q52 95 55 76M41 33L24 20L16 24M59 33L76 20L84 24M41 63L23 78L15 69M59 63L77 78L85 69",false,6)),
 ad("ese-ne-tekrema","Ese Ne Tekrema","Teeth and tongue","Friendship and mutual dependence.",ellipse(37,50,20,37)+ellipse(63,50,20,37)+repeat(4,i=>p("M25 "+(29+13*i)+"L38 "+(35+13*i)+"M75 "+(29+13*i)+"L62 "+(35+13*i),false,5))),
 ad("bese-saka","Bese Saka","Sack of kola nuts","Abundance and unity.",radial(4,ellipse(50,23,11,19))+c(50,50,8,true)),
 ad("boa-me","Boa Me Na Me Mmoa Wo","Help me, and I help you","Mutual aid and cooperation.",p("M16 28Q50 0 84 28L72 40Q50 17 28 40ZM16 72Q50 100 84 72L72 60Q50 83 28 60Z",true)+p("M16 28L84 72M84 28L16 72",false,10)),
 ad("nyame-biribi","Nyame Biribi Wo Soro","God is in the heavens","Hope and trust.",ellipse(31,50,22,36,0,true)+ellipse(69,50,22,36,0,true)+p("M50 23Q37 50 50 77Q63 50 50 23Z",false,5)),
 ad("wawa-aba","Wawa Aba","Seed of the wawa tree","Hardiness and perseverance.",p("M50 8Q83 16 81 50Q83 84 50 92Q17 84 19 50Q17 16 50 8Z",false,6)+p("M50 18L66 50L50 82L34 50Z",true)+p("M21 50H79",false,4)),
 ad("nea-onnim","Nea Onnim No Sua A, Ohu","One who does not know learns","Lifelong learning and seeking knowledge.",radial(4,p("M50 9H85V21H62V34H85V46H50V23H38V9Z",true))),
 ad("akoben","Akoben","War horn","Readiness and a call to action.",p("M42 82H69V68H43Q74 45 47 29Q22 13 33 4Q5 14 21 36Q32 50 47 55L28 61V70H42Z",true)+p("M25 83H75M25 94H75",false,6)),
 ad("sepow","Sepow","Knife","Justice.",p("M50 9L79 60H21Z",false,5)+p("M21 60Q12 87 50 93Q88 87 79 60",false,6)),
 ad("akofena","Akofena","Sword of war","Courage and valour.",mirror(p("M18 8Q40 5 39 30L28 49L67 87L61 93L20 53L8 61L6 51L17 43Q10 20 18 8Z",true))),
 ad("mpuannum","Mpuannum","Five tufts of hair","Loyalty and skill.",[ [30,26],[70,26],[50,50],[30,74],[70,74] ].map(([x,y])=>c(x,y,15,false,5)).join("")),
 ad("odo-nnyew","Odo Nnyew Fie Kwan","Love finds its way home","Devotion and the power of love.",mirror(p("M50 13C23 -2 8 21 18 42L50 88M50 30Q26 9 26 30Q26 43 40 36M50 88Q25 86 24 72",false,5))),
 ad("mmusuyidee","Mmusuyidee","That which removes misfortune","Good fortune and sanctity.",radial(4,p("M15 10H85L50 47Z",true))+c(50,50,5,true)),
 ad("funtunfunefu","Funtunfunefu Denkyemfunefu","Conjoined crocodiles","Unity in diversity and shared responsibility.",radial(4,p("M50 49Q39 34 44 22L39 11L50 3L61 11L56 22Q61 34 50 49M45 28L32 19L29 13M55 28L68 19L71 13",false,6))+c(50,50,12,true)),
 cultural("adire-moon-fruit","Olosupaeleso","Yoruba Àdìrẹ","Yoruba textile tradition · Nigeria","Moons and fruits, the documented name of a pattern associated with Ibadan. Original stylised arrangement.",adireRef,p("M43 12A39 39 0 1 0 84 75A32 32 0 0 1 43 12Z",true)+c(72,29,10,false,4)+c(84,49,6,true)+c(52,12,5,true)),
 cultural("adire-tops","Tops","Yoruba Àdìrẹ","Yoruba textile tradition · Nigeria","Concentric circles recall the comb-textured tops on documented cloth; a decorative radial pattern.","https://africa.si.edu/collection/object/nmafa_96-1-25",c(50,50,37)+c(50,50,24)+c(50,50,8,true)+radial(16,p("M50 11V23",false,3))),
 cultural("adire-star","Indigo star","Yoruba Àdìrẹ","Yoruba textile tradition · Nigeria","Decorative star inspired by textile patterns; no fixed symbolic meaning is claimed.","https://africa.si.edu/collection/object/nmafa_96-1-23",radial(8,p("M50 6L60 38L50 50L40 38Z",true))+c(50,50,9)),
 cultural("adire-triangles","Indigo triangles","Yoruba Àdìrẹ","Yoruba textile tradition · Nigeria","Repeating resist-dye-inspired triangles. An original decorative arrangement.","https://africa.si.edu/collection/object/nmafa_96-1-23",p("M10 45L30 10L50 45ZM50 45L70 10L90 45ZM10 55H50L30 90ZM50 55H90L70 90Z",true)),
 cultural("adire-branch","Branch pattern","Yoruba Àdìrẹ","Yoruba textile tradition · Nigeria","Branching forms observed in Àdìrẹ textiles; this decorative version suggests growth without asserting a traditional meaning.","https://africa.si.edu/collection/object/nmafa_96-1-14",p("M50 90V12M50 33L23 10M50 33L77 10M50 58L16 34M50 58L84 34M50 79L14 62M50 79L86 62",false,6)+repeat(3,i=>c(50,16+i*23,4,true))),
 cultural("bogolan-person","Human figure","Bamana Bogolan","Bamana textile tradition · Mali","A stylised human figure, inspired by documented figurative motifs; no universal meaning is claimed.",bogolanRef,c(50,16,8,true)+p("M50 27V63M15 47L50 32L85 47M50 63L22 91M50 63L78 91",false,8)),
 cultural("bogolan-paths","Finingoloni Sera Fla","Bamana Bogolan","Bamana textile tradition · Mali","Two winding paths, a documented pattern name. Original design uses two parallel meanders.",bogolanRef,p("M10 12H60Q90 12 90 29T60 46H38Q10 46 10 63T38 80H90M10 24H57Q76 24 76 29T57 34H38Q24 34 24 63T38 68H90",false,4)),
 cultural("bogolan-cushion","Cushion motif","Bamana Bogolan","Bamana textile tradition · Mali","A square with a cross represents a Mauritanian woman's cushion in a documented textile example.",bogolanRef,p("M13 13H87V87H13ZM22 22L78 78M78 22L22 78",false,6)+c(50,50,8,true)),
 cultural("bogolan-diamonds","Connected diamonds","Bamana Bogolan","Bamana textile tradition · Mali","Original connected geometric forms inspired by textile composition; decorative, not a fixed traditional symbol.",bogolanRef,p("M5 50L28 15L50 50L72 15L95 50L72 85L50 50L28 85Z",false,5)+p("M28 32L39 50L28 68L17 50ZM72 32L83 50L72 68L61 50Z",true)),
 cultural("bogolan-zigzag","Sahel zigzag","Bamana Bogolan","Bamana textile tradition · Mali","Original stepped zigzag inspired by graphic textile bands.",bogolanRef,p("M4 30L22 12L40 30L58 12L76 30L94 12M4 56L22 38L40 56L58 38L76 56L94 38M4 82L22 64L40 82L58 64L76 82L94 64",false,6)),
 cultural("ndebele-house","Heritage house","Ndebele-inspired geometry","Ndebele visual art · Southern Africa","Original architectural composition inspired by painted house walls; decorative.",ndebeleRef,p("M8 39L50 9L92 39V89H8ZM30 89V57H70V89M17 46H83M22 17V29M78 17V29",false,6)),
 cultural("ndebele-arch","Geometric arch","Ndebele-inspired geometry","Ndebele visual art · Southern Africa","Original stepped arch with strong architectural lines; no inherited symbolic meaning is claimed.",ndebeleRef,p("M9 91V38H24V23H39V9H61V23H76V38H91V91H69V48H31V91Z",false,6)),
 cultural("ndebele-diamond","Diamond emblem","Ndebele-inspired geometry","Ndebele visual art · Southern Africa","Original layered diamond with balanced contrasting forms.",ndebeleRef,p("M50 5L95 50L50 95L5 50ZM50 23L77 50L50 77L23 50Z",false,7)+p("M50 36L64 50L50 64L36 50Z",true)),
 cultural("ndebele-triangle","Architectural triangle","Ndebele-inspired geometry","Ndebele visual art · Southern Africa","Original geometric roof-like composition; decorative.",ndebeleRef,p("M50 8L94 89H6ZM50 30L71 69H29ZM14 78H86",false,6)),
 cultural("ndebele-bands","Rectangular bands","Ndebele-inspired geometry","Ndebele visual art · Southern Africa","Original alternating rectangular pattern inspired by architectural borders.",ndebeleRef,p("M9 10H91V90H9ZM9 32H91M9 68H91M31 10V32M69 10V32M27 68V90M73 68V90",false,6)+p("M36 40H64V60H36Z",true)),
 cultural("rwanda-wing","Wing geometry","Rwanda-inspired geometry","Rwandan decorative arts","Original wing-like triangles; inspired by the idea of Ibaba (wing). Not an authentic reproduction of a heritage pattern.",rwRef,p("M12 18L49 44L12 86ZM88 18L51 44L88 86Z",false,6)+p("M50 48V87",false,4)),
 cultural("rwanda-radiance","Radiance geometry","Rwanda-inspired geometry","Rwandan decorative arts","Original radiating form; inspired by the idea of brightness associated with Itangaza, not a traditional design reproduction.",rwRef,radial(6,p("M44 32L50 8L56 32Z",true))+c(50,50,14,false,5)),
 cultural("rwanda-support","Support geometry","Rwanda-inspired geometry","Rwandan decorative arts","Original interlocking support forms; inspired by the roof-support reference of Abashi. Not a reproduction.",rwRef,p("M10 10L62 30L90 90L38 70ZM90 10L38 30L10 90L62 70Z",false,5)),
 cultural("rwanda-river","River geometry","Rwanda-inspired geometry","Rwandan decorative arts","Original flowing river geometry; inspired by the river reference of Umuraza, not the traditional pattern.",rwRef,p("M12 9Q90 24 50 40T12 70Q45 90 88 91M25 9Q100 24 64 40T25 70Q58 84 88 78",false,5)),
 cultural("amazigh-diamond","Atlas diamond","Amazigh-inspired geometry","Amazigh visual traditions · North Africa","Original woven-diamond-inspired ornament; no universal cultural meaning is claimed.",amazighRef,p("M50 5L87 50L50 95L13 50ZM50 22L73 50L50 78L27 50Z",false,5)+p("M50 13V87M22 50H78",false,3)),
 cultural("amazigh-chevron","Chevron","Amazigh-inspired geometry","Amazigh visual traditions · North Africa","Original angular stripe inspired by textile borders.",amazighRef,repeat(3,i=>p("M10 "+(15+i*25)+"L50 "+(43+i*25)+"L90 "+(15+i*25),false,5))),
 cultural("amazigh-lattice","Triangular lattice","Amazigh-inspired geometry","Amazigh visual traditions · North Africa","Original lattice of triangles inspired by woven ornament.",amazighRef,p("M50 8L92 90H8ZM29 49H71M29 49L50 90L71 49",false,5)),
 cultural("amazigh-square","Woven square","Amazigh-inspired geometry","Amazigh visual traditions · North Africa","Original woven-grid geometry; decorative rather than a claim of fixed meaning.",amazighRef,p("M11 11H89V89H11ZM11 37H89M11 63H89M37 11V89M63 11V89",false,4)+p("M37 37H63V63H37Z",true)),
 cultural("amazigh-medallion","Geometric medallion","Amazigh-inspired geometry","Amazigh visual traditions · North Africa","Original symmetrical medallion inspired by geometric textile arts.",amazighRef,radial(4,p("M50 5L64 24L50 43L36 24Z",false,5))+p("M44 44H56V56H44Z",true)),
 ornament("royal-scroll","Royal scroll","Ornamental","Elegant curling corner detail.",corner),
 ornament("victorian-flourish","Victorian flourish","Ornamental","Symmetrical calligraphic curls.",mirror(p("M50 62C38 18 14 19 14 42C14 60 41 59 34 41Q26 29 25 41Q27 47 32 45M50 64Q27 75 7 58M50 62Q40 73 43 83",false,3))),
 ornament("baroque-corner","Baroque corner","Ornamental","Layered sculpted leaf and scroll.",corner+g(leaf,"translate(-3 -3) scale(.62)")+p("M9 74Q38 61 58 66Q38 44 32 59M67 8Q54 40 59 58Q39 38 52 32",false,3)),
 ornament("vine","Botanical vine","Botanical","Flowing leaf and stem pattern.",p("M7 81Q46 80 48 49Q50 22 92 12",false,3)+g(leaf,"translate(-13 23) scale(.65)")+g(leaf,"translate(29 -2) scale(.62)")),
 ornament("laurel","Laurel wreath","Botanical","Traditional achievement wreath.",mirror(p("M50 88Q11 75 18 12",false,3)+repeat(5,i=>ellipse(23+i*3,22+i*12,4,10,-35,true)))),
 ornament("rosette","Floral rosette","Botanical","Radiating petals.",flower),
 ornament("filigree","Filigree","Ornamental","Interwoven delicate curls.",radial(4,g(spiral,"translate(28 28) scale(.8)"))+c(50,50,13,false,2)),
 ornament("guilloche","Guilloché","Classic","Fine interwoven bands.",repeat(8,i=>ellipse(50,50,39,15,i*22.5))),
 ornament("art-deco","Art Deco fan","Art Deco","Symmetrical stepped fan.",repeat(6,i=>p("M"+(12+i*6)+" 85V"+(18+i*9)+"H"+(88-i*6)+"V85",false,2.5))),
 ornament("geometric","Geometric diamond","Contemporary","Clean angular accent.",p("M50 5L95 50L50 95L5 50Z M50 21L79 50L50 79L21 50Z",false,3)),
 ornament("academic","Academic crest","Academic","Formal shield and open book.",p("M15 12H85V47Q82 78 50 92Q18 78 15 47Z",false,4)+p("M50 36Q38 25 27 29V59Q39 54 50 65Q61 54 73 59V29Q62 25 50 36V65",false,3)),
 ornament("minimal","Minimal divider","Minimalist","Subtle symmetric line.",p("M4 50H34L50 36L66 50H96M34 50L50 64L66 50",false,3)),
];
export const motifById=(id:ArtId)=>MOTIFS.find(m=>m.id===id);
const safeHex=(s:string)=>/^#[0-9a-f]{6}$/i.test(s)?s:"#202020";
export const motifMarkup=(id:ArtId)=>motifById(id)?.art??"";
export const motifData=(id:ArtId,colour:string)=>"data:image/svg+xml;charset=utf-8,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" color="'+safeHex(colour)+'">'+motifMarkup(id)+'</svg>');
/** Render only allowlisted vectors and numeric layout; no remote content/markup. */
export function decorationSvg(value:Decoration,width:number,height:number){
 const d=validateDecoration(value);const w=Math.max(.1,Math.min(500,Number(width)||.1)),h=Math.max(.1,Math.min(500,Number(height)||.1)),min=Math.min(w,h);
 const inset=Math.min(d.inset,min*.23),size=Math.min(d.size,Math.max(.5,min*.30)),frameCount=d.frame==="double"?2:d.frame==="triple"?3:d.frame==="none"?0:1,frameDepth=frameCount?frameCount*d.thickness+(frameCount-1)*d.frameGap+Math.min(1,size*.12):0,a=Math.min(min*.47,inset+size/2+frameDepth),b=w-a,t=a,u=h-a;
 const sides=d.placement==="all"?["top","bottom","left","right"]:d.placement==="horizontal"?["top","bottom"]:d.placement==="vertical"?["left","right"]:[d.placement];
 const mark=(x:number,y:number,s:number,i:number,angle=0)=>{
 const id=i%2&&d.alternate!=="none"?d.alternate:d.motif;if(id==="none")return "";
 const rad=(angle+d.rotation)*Math.PI/180,fit=Math.max(1,Math.abs(Math.cos(rad))+Math.abs(Math.sin(rad)));
 return '<g color="'+(i%2&&d.alternate!=="none"?d.secondColour:d.colour)+'" transform="translate('+x+' '+y+') rotate('+(angle+d.rotation)+') scale('+(d.flipX?-1:1)*s/100/fit+' '+(d.flipY?-1:1)*s/100/fit+') translate(-50 -50)">'+motifMarkup(id)+'</g>';
 };
 let markup="",i=0;
 const edge=(x1:number,y1:number,x2:number,y2:number,angle:number,skipEnds:boolean)=>{
  const length=Math.hypot(x2-x1,y2-y1),segments=Math.min(121,Math.floor(length/(size+d.gap))),count=skipEnds?Math.max(0,segments-1):Math.max(1,Math.min(120,segments+1));
  for(let j=0;j<count;j++){const f=skipEnds?(j+1)/(count+1):count===1?.5:j/(count-1);markup+=mark(x1+(x2-x1)*f,y1+(y2-y1)*f,size,i++,angle);}
 };
 const corners=[["top-left",a,t,0],["top-right",b,t,90],["bottom-right",b,u,180],["bottom-left",a,u,270]] as const;
 if(d.placement==="single"||d.placement==="watermark"){markup+=mark(w/2,h/2,Math.min(w,h)*.95,0);}
 else{
  if(d.placement==="all"||d.placement==="corners"||corners.some(c=>c[0]===d.placement))for(const [name,x,y,angle] of corners)if(d.placement==="all"||d.placement==="corners"||d.placement===name)markup+=mark(x,y,size,i++,angle);
  if(sides.includes("top"))edge(a,t,b,t,0,d.placement==="all");
  if(sides.includes("bottom"))edge(b,u,a,u,180,d.placement==="all");
  if(sides.includes("left"))edge(a,u,a,t,270,d.placement==="all");
  if(sides.includes("right"))edge(b,t,b,u,90,d.placement==="all");
 }
 let frame="";
 const count=d.frame==="double"?2:d.frame==="triple"?3:d.frame==="none"?0:1;
 for(let j=0;j<count;j++){
  const offset=inset+j*(d.thickness+d.frameGap)+d.thickness/2;
  if(offset*2>=min)break;
  const line=d.frame==="dotted"?' stroke-dasharray="'+d.thickness+' '+(d.thickness*2.6)+'" stroke-linecap="round"':d.frame==="dashed"?' stroke-dasharray="'+(d.thickness*5)+' '+(d.thickness*3)+'"':"";
  if(d.placement==="all"||d.placement==="corners"||d.placement==="single"||d.placement==="watermark")
   frame+='<rect x="'+offset+'" y="'+offset+'" width="'+(w-2*offset)+'" height="'+(h-2*offset)+'" rx="'+Math.min(d.radius,(min-2*offset)/2)+'" fill="none" stroke="'+(j%2?d.secondColour:d.colour)+'" stroke-width="'+d.thickness+'"'+line+'/>';
  else for(const side of sides){const path=side==="top"?"M"+offset+" "+offset+"H"+(w-offset):side==="bottom"?"M"+offset+" "+(h-offset)+"H"+(w-offset):side==="left"?"M"+offset+" "+offset+"V"+(h-offset):side==="right"?"M"+(w-offset)+" "+offset+"V"+(h-offset):"";if(path)frame+='<path d="'+path+'" stroke="'+(j%2?d.secondColour:d.colour)+'" fill="none" stroke-width="'+d.thickness+'"'+line+'/>';}
 }
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'mm" height="'+h+'mm" viewBox="0 0 '+w+' '+h+'"><g opacity="'+d.opacity+'">'+frame+markup+'</g></svg>';
}
export function decorationData(value:Decoration,w:number,h:number){return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(decorationSvg(value,w,h));}
