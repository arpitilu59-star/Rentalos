import type {SupabaseClient} from "@supabase/supabase-js";

// Only sign paths belonging to the verified submission. Associate results by path,
// never by position, so a missing image cannot be shown against another bill.
export async function proofPhotos(
  admin: SupabaseClient,
  bucket: "meter-photos" | "payment-proofs",
  evidence: {path?: string | null; folder: string}[],
) {
  const links = new Map<string, string>();
  const paths = [...new Set(evidence.flatMap(({path, folder}) => {
    if (!path?.startsWith(folder + "/") || !/^[\w.-]+\.(?:jpe?g|png|webp)$/i.test(path.slice(folder.length+1))) return [];
    return [path];
  }))];
  if (!paths.length) return links;
  const {data, error} = await admin.storage.from(bucket).createSignedUrls(paths, 600);
  if (error) throw new Error("Could not load proof photos. Please try again.");
  for (const file of data ?? []) {
    if (file.path && file.signedUrl && !file.error) links.set(file.path,file.signedUrl);
  }
  return links;
}
