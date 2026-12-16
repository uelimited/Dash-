// Project documents: client input files kept in backend/project-documents/<project id>/<folder>/.
// Folders are numbered so they sort in this order on disk; the number is never shown.
export const DOCUMENT_CATEGORIES=[
  {folder:"01 Contract & LOI",label:"Contract & LOI"},
  {folder:"02 Project Planning",label:"Project Planning"},
  {folder:"03 MEP Technical Specifications & Makes",label:"MEP Technical Specifications & Makes"},
  {folder:"04 BOQ",label:"BOQ"},
  {folder:"05 Drawings",label:"Drawings"},
  {folder:"06 Other Documents",label:"Other Documents"},
] as const;
export const DRAWINGS_FOLDER="05 Drawings";
// Client drawings are filed by discipline inside Drawings.
export const DRAWING_DISCIPLINES=["Architectural","Structural","Electrical","HVAC","PHE","Fire Fighting","ELV & BMS","General"] as const;
export const MAX_DOCUMENT_BYTES=10*1024*1024;

export const documentLabel=(folder:string)=>folder.replace(/(^|\/ )\d+\s+/g,"$1");

/** Best guess of where a file belongs, from its name. The person can change it before uploading. */
export function guessCategory(name:string):{folder:string;discipline:string}{
  const n=name.toLowerCase(),drawing={folder:DRAWINGS_FOLDER,discipline:guessDiscipline(n)};
  if(/\.(dwg|dxf|rvt|nwd|ifc)$/.test(n)||/drawing|dwg|layout|sld|schematic|section|elevation|plan\b|gfc/.test(n))return drawing;
  if(/boq|bill of quantit|price/.test(n))return {folder:"04 BOQ",discipline:""};
  if(/spec|makes|vendor list/.test(n))return {folder:"03 MEP Technical Specifications & Makes",discipline:""};
  if(/loi|contract|agreement|work order|purchase order|\bpo\b|tender/.test(n))return {folder:"01 Contract & LOI",discipline:""};
  if(/timeline|schedule|programme|program|manpower|tools|mom|minutes|kick ?off/.test(n))return {folder:"02 Project Planning",discipline:""};
  return {folder:"06 Other Documents",discipline:""};
}
function guessDiscipline(n:string){
  if(/arch/.test(n))return "Architectural";
  if(/struct/.test(n))return "Structural";
  if(/elect|lt |ht |sld|lighting|power/.test(n))return "Electrical";
  if(/hvac|chiller|duct|ahu|crah|cooling/.test(n))return "HVAC";
  if(/phe|plumb|drain|water/.test(n))return "PHE";
  if(/fire|sprinkler|fa |fps/.test(n))return "Fire Fighting";
  if(/elv|bms|cctv|access|security/.test(n))return "ELV & BMS";
  return "General";
}

/** Uploads one file into a project's documents. Admin only; the server checks. */
export async function uploadDocument(projectId:string,file:File,folder:string,discipline:string){
  const query=new URLSearchParams({project:projectId,folder,name:file.name});
  if(folder===DRAWINGS_FOLDER&&discipline)query.set("discipline",discipline);
  const response=await fetch(`/dash-api/project-documents?${query}`,{method:"POST",body:file,credentials:"same-origin",headers:{"Content-Type":"application/octet-stream","X-Dash-Request":"1"}});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||`${file.name} could not be uploaded.`);
  return data as {path:string};
}
