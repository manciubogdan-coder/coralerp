/** Global CEO AI switch. Missing settings fail closed so no AI credits are spent. */
export async function ceoAiEnabled(cloud: any): Promise<boolean> {
  const { data, error } = await cloud.from("ceo_ai_settings").select("enabled").eq("id", true).maybeSingle();
  if (error) throw error;
  return data?.enabled === true;
}
