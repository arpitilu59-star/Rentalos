import { RentalGuide } from "@/components/RentalGuide";
import { Route as Settings } from "@/routes/_authenticated/settings";
import { AdditionalCharges } from "@/components/AdditionalCharges";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route as Listing } from "@/routes/myr/landlord/$id";
import { Route as Contact } from "@/routes/contact";
import { createRoot } from "react-dom/client";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { Route as Home } from "@/routes/index";
import { Route as Browse } from "@/routes/myr/browse";
import { Route as Dashboard } from "@/routes/_authenticated/rentdesk";
import { parseBrowseSearch } from "@/lib/browse-filters";
import "@/styles.css";

const root = createRootRoute({ component: Outlet });
const home = createRoute({
  getParentRoute: () => root,
  path: "/",
  component: Home.options.component,
});
const browse = Browse.update({
  getParentRoute: () => root,
  path: "/myr/browse",
  id: "/myr/browse",
  validateSearch: parseBrowseSearch,
});
const dashboard = createRoute({
  getParentRoute: () => root,
  path: "/rentdesk",
  component: Dashboard.options.component,
});
const contact = createRoute({
  getParentRoute: () => root,
  path: "/contact",
  component: Contact.options.component,
});
const listing = Listing.update({getParentRoute:()=>root,path:"/myr/landlord/$id",id:"/myr/landlord/$id"});
const fallback = createRoute({
  getParentRoute: () => root,
  path: "$",
  component: () => (
    <main className="p-8">
      Mock destination. <a href="/">Return home</a>
    </main>
  ),
});
function ChargeDemo() { const [rows, setRows] = React.useState<{label:string;amount:number}[]>([]); return <main className="mx-auto max-w-lg p-8"><h1>Room 101</h1><label>Rent amount<input type="number" defaultValue="8000"/></label><AdditionalCharges value={rows} onChange={setRows}/></main>; }
const extraRoutes = [createRoute({getParentRoute:()=>root,path:"/for-landlords",component:()=> <RentalGuide owner/>}),createRoute({getParentRoute:()=>root,path:"/how-it-works",component:()=> <RentalGuide/>}),createRoute({getParentRoute:()=>root,path:"/settings",component:Settings.options.component}),createRoute({getParentRoute:()=>root,path:"/qa/charges",component:ChargeDemo})];
const router = createRouter({
  routeTree: root.addChildren([home, browse, dashboard, contact, listing, ...extraRoutes, fallback]),
});
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
