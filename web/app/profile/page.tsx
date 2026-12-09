import { get } from "../api";
import ProfileClient from "./client";
export const dynamic = "force-dynamic";
export default async function Profile() {
  const { data, error } = await get<any>("/api/profile");
  return (<><h1>CV &amp; Profile</h1>{error && <div className="card bad" role="alert">{error}</div>}{data && <ProfileClient initial={data} />}</>);
}
