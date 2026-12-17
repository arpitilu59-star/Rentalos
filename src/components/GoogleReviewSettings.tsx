import {useState} from "react";
import {useMutation, useQuery, useQueryClient} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {googleReviewLink} from "@/lib/google-review-link";
import {readReviewDestination, saveReviewDestination} from "@/lib/community.functions";

export function GoogleReviewSettings() {
  const read = useServerFn(readReviewDestination);
  const save = useServerFn(saveReviewDestination);
  const client = useQueryClient();
  const [edit, setEdit] = useState<string | null>(null);
  const key = ["review-destination"];
  const current = useQuery({queryKey:key,queryFn:()=>read(),retry:false,gcTime:0});
  const change = useMutation({
    mutationFn:(url:string)=>save({data:{url}}),
    onSuccess:(result)=>{
      client.setQueryData(key,result);
      setEdit(null);
      void client.invalidateQueries({queryKey:["public-reviews"]});
    },
  });
  if(!current.data) return null;
  const url = edit ?? current.data.url;
  const valid = !url.trim() || !!googleReviewLink(url);
  return <details className="rounded-xl border bg-card p-4 text-sm">
    <summary className="cursor-pointer font-semibold">Google reviews · {current.data.url ? "Link active" : "Link hidden"}</summary>
    <p className="my-3 text-muted-foreground">Use the review link from RentalOS’s verified Google Business Profile. Visitors can review you directly on Google. Google ratings stay separate from RentalOS reviews.</p>
    <form className="flex flex-wrap gap-3" onSubmit={e=>{e.preventDefault(); if(valid)change.mutate(url.trim());}}>
      <input type="url" className="min-w-0 flex-1 rounded-lg border bg-background p-2" aria-label="Google review link" placeholder="https://g.page/r/…/review" value={url}
        onChange={e=>{setEdit(e.target.value);change.reset();}} disabled={change.isPending}/>
      <button disabled={!valid || change.isPending || url===current.data.url} className="rounded-lg bg-primary text-primary-foreground px-4 py-2 disabled:opacity-50">
        {url.trim() ? "Save link" : "Hide link"}
      </button>
    </form>
    {!valid && <p role="alert">Use the direct g.page review link or Google write-review link with a Place ID.</p>}
    {change.isError && <p role="alert">Could not update the link.</p>}
    {change.isSuccess && <p role="status">Saved.</p>}
    {current.data.url && <a className="block mt-2 underline" href={current.data.url} rel="noreferrer" target="_blank">Check saved link</a>}
  </details>;
}
