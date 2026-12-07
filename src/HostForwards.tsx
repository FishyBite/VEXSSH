import { Plus, Trash2 } from "lucide-react";
import { Button, IconButton, Field } from "./ui";
import type { SavedForward } from "./types";

export function HostForwards({rules, change}: {rules: SavedForward[]; change: (rules: SavedForward[]) => void}) {
  const update = (index: number, patch: Partial<SavedForward>) => change(rules.map((rule, i) => i === index ? {...rule, ...patch} : rule));
  return <section className="saved-forward-editor span-2" aria-label="Saved port forwards">
    <div className="section-heading"><strong>Saved port forwards</strong>
      <Button disabled={rules.length >= 32} onClick={() => change([...rules, {id:crypto.randomUUID(), type:"local", bindHost:"127.0.0.1", bindPort:8080, targetHost:"127.0.0.1", targetPort:80, autoStart:false}])}><Plus size={14}/>Add rule</Button>
    </div>
    {rules.map((rule, i) => <fieldset key={rule.id}><legend>Rule {i + 1}</legend>
      <Field label="Type"><select value={rule.type} onChange={e=>update(i,{type:e.target.value as SavedForward["type"]})}><option value="local">Local</option><option value="remote">Remote</option><option value="dynamic">SOCKS5</option></select></Field>
      <Field label="Listen on"><input required maxLength={253} value={rule.bindHost} onChange={e=>update(i,{bindHost:e.target.value})}/></Field>
      <Field label="Listen port"><input type="number" min="1" max="65535" required value={rule.bindPort || ""} onChange={e=>update(i,{bindPort:Number(e.target.value)})}/></Field>
      {rule.type !== "dynamic" && <><Field label="Destination"><input required maxLength={253} value={rule.targetHost} onChange={e=>update(i,{targetHost:e.target.value})}/></Field><Field label="Destination port"><input type="number" min="1" max="65535" required value={rule.targetPort || ""} onChange={e=>update(i,{targetPort:Number(e.target.value)})}/></Field></>}
      <label className="checkbox-field"><input type="checkbox" checked={rule.autoStart} onChange={e=>update(i,{autoStart:e.target.checked})}/>Start on connect</label>
      <IconButton label={`Remove forwarding rule ${i+1}`} onClick={()=>change(rules.filter(r => r.id !== rule.id))}><Trash2 size={15}/></IconButton>
    </fieldset>)}
  </section>;
}
