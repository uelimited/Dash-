import { randomUUID as importId } from 'node:crypto';
import { validateWorkspace, type SavedWorkspace } from './workspace';
import { RowEditError } from '../row-edits';
import { applyBatches } from '../register-updates';
import { readProjectWorkbook, previewProjectWorkbook } from '@/sidebar/trackers/import/server-project-import';
import type { TdsImportEntry } from '@/sidebar/trackers/import/server-tds-import';

type WorkbookRequest = { saved: SavedWorkspace; projectId: string; filename: string; base64: string; selection?: string };

export async function prepareWorkbook(input: WorkbookRequest) {
  const { saved } = input;
  const sheets = await readProjectWorkbook(Buffer.from(input.base64, 'base64'));
  const project=saved.workspace.projects.find(item=>item.id===input.projectId);
  if(!project||!saved.initialized)throw new RowEditError("Project not found.",404);
  const {preview,layouts,linkProcurement}=previewProjectWorkbook(project,sheets);
  if(!input.selection){
    return preview;
  }
  if(input.selection.length!==preview.rows.length)throw new RowEditError("The selection changed. Run the preview again.",409);
  const selected=preview.rows.filter((_,index)=>input.selection?.[index]==="1");
  if(!selected.length)throw new RowEditError("Select at least one row to apply.");
  const selectedMaterials=new Set(selected.filter(row=>row.isNew&&row.tracker!=="design"&&row.tracker!=="wms").map(row=>row.id));
  const selectedDrawings=selected.filter(row=>row.isNew&&row.tracker==="design");
  const selectedWms=selected.filter(row=>row.tracker==="wms");
  if((project.wms?.length??0)+selectedWms.filter(row=>row.isNew).length>10000||project.items.length+selectedMaterials.size>10000||project.design.length+selectedDrawings.length>10000)
    throw new RowEditError("The project would exceed its register limit.");
  const entry:TdsImportEntry={
    id:importId(),filename:input.filename,email:"Local user",importedAt:new Date().toISOString(),
    updated:selected.filter(row=>!row.isNew).length,added:selected.filter(row=>row.isNew).length,issues:preview.issues.length,
  };
  const sourceDate=project.sources?.tds?.asOf||project.asOf;
  const batches:Parameters<typeof applyBatches>[1]=[];
  const materialIds=new Set(project.items.map(row=>row.id));
  for(const {section,sheet} of preview.trackers){
    if(section==="wms")continue;
    const group=selected.filter(row=>row.tracker===section&&row.sheet===sheet);
    if(!group.length)continue;
    const batch=(register:typeof section,includeEmbedded=false)=>{
      const rows=group.flatMap(row=>{
        const edits=row.changes.filter(change=>change.section!=="workbook"&&(change.section??section)===register);
        if(includeEmbedded&&!edits.length)return [];
        const previous=(register==="design"?project.design:project.items).find(item=>item.id===row.id);
        const isNew=!includeEmbedded&&row.isNew&&(register==="design"||!materialIds.has(row.id));
        if(register!=="design")materialIds.add(row.id);
        const values=Object.fromEntries(edits.filter(change=>isNew||!row.isNew||change.key!=="name"&&change.key!=="trade").map(change=>[change.key,change.after]));
        return [{
          id:row.id,isNew,values,
          reviewedManual:Object.fromEntries(edits.filter(change=>change.manual).map(change=>[change.key,previous?.manualFields?.[change.key]])),
        }];
      });
      if(rows.length)batches.push({
        id:entry.id+"-"+batches.length,section:register,file:entry.filename,sheet,
        asOf:project.sources?.[register]?.asOf||sourceDate,importedAt:entry.importedAt,rows,
      });
    };
    batch(section);
    if(section==="tds"&&linkProcurement)batch("procurement",true);
  }
  const next=applyBatches(project,batches);
  if(selectedWms.length){
    const rows=new Map((next.wms??[]).map(row=>[row.id,row]));
    for(const row of selectedWms){
      rows.set(row.id,{...rows.get(row.id),id:row.id,...Object.fromEntries(row.changes.filter(change=>change.section!=="workbook").map(change=>[change.key,change.after]))});
    }
    next.wms=[...rows.values()];
    next.history=[{id:entry.id+"-wms",name:`WMS updated from ${entry.filename}`,date:entry.importedAt},...next.history].slice(0,1000);
  }
  if(layouts.tds?.columns.length&&selected.some(row=>row.tracker==="tds"))next.trackerWorkbook=layouts.tds;
  for(const [section,key] of [["procurement","procurementWorkbook"],["design","drawingWorkbook"],["wms","wmsWorkbook"]] as const){
    const sheets=new Set(selected.filter(row=>row.tracker===section).map(row=>row.sheet));
    const incoming=[...sheets].flatMap(sheet=>sheet&&layouts[section].get(sheet)?[layouts[section].get(sheet)!]:[]);
    if(!incoming.length)continue;
    const columns=new Map([...next[key]?.columns??[],...incoming.flatMap(layout=>layout.columns)].map(column=>[column.key,column]));
    next[key]={materialLabel:incoming[0].materialLabel,columns:[...columns.values()]};
  }
  const materials=new Map(next.items.map(row=>[row.id,row]));
  const drawings=new Map(next.design.map(row=>[row.id,row]));
  const wms=new Map((next.wms??[]).map(row=>[row.id,row]));
  const original=new Map(project.items.map(row=>[row.id,row]));
  for(const imported of selected){
    const material=imported.tracker==="tds"||imported.tracker==="procurement";
    const row=(imported.tracker==="design"?drawings:imported.tracker==="wms"?wms:materials).get(imported.id)!;
    if(material){
      const previous=original.get(row.id);
      if(imported.isNew&&!row.registerSections)row.registerSections=[];
      const sections=new Set<string>(row.registerSections??["tds","procurement"]);
      sections.add(imported.tracker!);
      if(imported.tracker==="tds"&&linkProcurement)sections.add("procurement");
      if(!previous||row.registerSections)row.registerSections=[...sections];
      if(imported.isNew&&sections.has("procurement")&&row.stage==="Not recorded")row.stage="Not started";
    }
    const custom=imported.changes.filter(change=>change.section==="workbook");
    if(!custom.length)continue;
    row.workbookCells={...row.workbookCells,...Object.fromEntries(custom.map(change=>[change.key,change.after]))};
    row.changeHistory=[...(row.changeHistory??[]),{
      id:entry.id+":"+imported.tracker+":"+row.id,date:entry.importedAt,section:imported.tracker,source:entry.filename,
      action:"Workbook fields updated",changes:custom.map(change=>({field:change.label,before:change.before,after:change.after})),
    }];
  }
  const workspace={...saved.workspace,projects:saved.workspace.projects.map(item=>item.id===project.id?next:item)};
  validateWorkspace(workspace);
  return { entry, workspace };
}
