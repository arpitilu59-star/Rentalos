import { Postcard } from "./Decks";
import { useCardMotion } from "./CardMotion";
import { usePeriod } from "@/season27/web";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { KNOWN_CITIES, slugifyCity } from "@/lib/cities";
import photos from "@/lib/city-photos.json";
import { getAvailableRentalCities } from "@/lib/city-listing.functions";
import { supportWhatsAppUrl } from "@/lib/support";
export function Symbols({ subpage = false }: { subpage?: boolean }) {
  return (
    <>
      <svg aria-hidden="true" className="sprite" xmlns="http://www.w3.org/2000/svg">
        <symbol id="heart" viewBox="0 0 24 24">
          <path d="M20.4 5.1a5.3 5.3 0 0 0-7.5 0L12 6l-.9-.9a5.3 5.3 0 0 0-7.5 7.5L12 21l8.4-8.4a5.3 5.3 0 0 0 0-7.5Z"></path>
        </symbol>
        <symbol id="pin" viewBox="0 0 24 24">
          <path d="M20 10c0 5.2-8 12-8 12S4 15.2 4 10a8 8 0 1 1 16 0Z"></path>
          <circle cx="12" cy="10" r="2.7"></circle>
        </symbol>
        <symbol id="search" viewBox="0 0 24 24">
          <circle cx="10" cy="10" r="7.3"></circle>
          <path d="m15.5 15.5 6 6"></path>
        </symbol>
        <symbol id="house" viewBox="0 0 24 24">
          <path d="m2 10 10-8 10 8M4 9v12h6v-7h4v7h6V9"></path>
        </symbol>
        <symbol id="chev" viewBox="0 0 24 24">
          <path d="m6 9 6 6 6-6"></path>
        </symbol>
        <symbol id="close" viewBox="0 0 24 24">
          <path d="M5 5l14 14M5 19 19 5"></path>
        </symbol>
        <symbol id="bars" viewBox="0 0 24 24">
          <path d="M3 6h18M3 12h18M3 18h18"></path>
        </symbol>
        <symbol id="tune" viewBox="0 0 24 24">
          <path d="M3 7h4m4 0h10M3 17h10m4 0h4"></path>
          <circle cx="9" cy="7" r="2.2"></circle>
          <circle cx="15" cy="17" r="2.2"></circle>
        </symbol>
        <symbol id="bed" viewBox="0 0 24 24">
          <path d="M2 19V6m0 10h20v3m0-3v-4a3 3 0 0 0-3-3h-8v7"></path>
          <circle cx="6.5" cy="11" r="2"></circle>
        </symbol>
        <symbol id="plus" viewBox="0 0 24 24">
          <path d="M12 4v16M4 12h16"></path>
        </symbol>
        <symbol id="play" viewBox="0 0 24 24">
          <path d="m7 4 12 8-12 8Z" fill="currentColor"></path>
        </symbol>
        <symbol id="pause" viewBox="0 0 24 24">
          <path d="M9 5v14m6-14v14" strokeWidth="3"></path>
        </symbol>
      </svg>
      <a className="skip" href={subpage ? "/#homes" : "#homes"}>
        Skip to rooms
      </a>
    </>
  );
}
export function Stories() {
  const { regional } = usePeriod();
  return (
    <>
      <section className="wrap block stories reveal" id="stories">
        <div className="heading">
          <h2>
            Make room for the <em>good stuff.</em>
          </h2>
          <a className="text" href="#how-it-works">
            See how it works
          </a>
        </div>
        <div className="trio" data-magnetic={regional ? "on" : undefined}>
          <a className="storyLink" href="#homes">
            <div className="tilt">
              <div className="photo visit"></div>
            </div>
            <h3>Find your place.</h3>
            <p>See the room, compare the rent and check the house rules before a visit.</p>
            <span className="text">Find a room</span>
          </a>
          <a className="storyLink" href="#partner">
            <div className="tilt">
              <div className="photo money"></div>
            </div>
            <h3>Know where each rupee goes.</h3>
            <p>See rent, electricity and extra charges separately on your monthly bill.</p>
            <span className="text">Try the bill calculator</span>
          </a>
          <a className="storyLink" href="#android-apps">
            <div className="tilt">
              <div className="photo care"></div>
            </div>
            <h3>Settle in together.</h3>
            <p>Send a repair request, follow the updates and keep a record of your stay.</p>
            <span className="text">Explore the apps</span>
          </a>
        </div>
      </section>
      <CityRail />
    </>
  );
}
export function Features() {
  const { regional } = usePeriod();
  return (
    <section className="wrap block features reveal" id="features">
      <div>
        <div className="label">RentalOS features</div>
        <h2>
          Everything in
          <br /> <em>one place.</em>
        </h2>
        <p className="intro">
          Keep rental terms, bills and repairs together, from both sides of the door.
        </p>
        <a className="text" href="#android-apps">
          See the app screens
        </a>
      </div>
      <div className="questions" data-ros={regional ? "questions" : undefined}>
        <details open>
          <summary>
            Rent and bills
            <svg>
              <use href="#plus"></use>
            </svg>
          </summary>
          <p>
            Check the billing period, due date and individual charges. Owners can review payment
            proof before marking a bill paid.
          </p>
        </details>
        <details>
          <summary>
            Meter readings
            <svg>
              <use href="#plus"></use>
            </svg>
          </summary>
          <p>
            Compare the meter photo with the previous reading. Review any unexpected drop before
            splitting the bill.
          </p>
        </details>
        <details>
          <summary>
            Maintenance
            <svg>
              <use href="#plus"></use>
            </svg>
          </summary>
          <p>
            Report a leak or a broken switch. The owner can follow up and update the repair status.
          </p>
        </details>
        <details>
          <summary>
            Tenant communication
            <svg>
              <use href="#plus"></use>
            </svg>
          </summary>
          <p>Keep reminders and property updates together with the stay they belong to.</p>
        </details>
        <details>
          <summary>
            Listing checks
            <svg>
              <use href="#plus"></use>
            </svg>
          </summary>
          <p>
            Look for the property verification label and watch a room tour where available. Confirm
            the room and its condition before booking.
          </p>
        </details>
        <details>
          <summary>
            Rental terms
            <svg>
              <use href="#plus"></use>
            </svg>
          </summary>
          <p>
            Review charges, parking, food preferences, visitor rules and the move-out terms for the
            room.
          </p>
        </details>
      </div>
    </section>
  );
}
export function Roommates() {
  return (
    <section className="wrap roommates reveal" id="roommates">
      <div className="scene">
        <div
          aria-label="Friends spending time together"
          className="picture friends"
          role="img"
        ></div>
      </div>
      <div className="story">
        <div className="label">Roommates</div>
        <h2>
          Roommate chahiye?
          <br />
          <em>Apne jaisa dhoondho.</em>
        </h2>
        <p>
          Sharing a room means sharing a routine. Compare sleep schedules, food preferences and
          budgets before you decide who to live with.
        </p>
        <a className="cta" href="/myr/roommates">
          Find a roommate
        </a>
      </div>
    </section>
  );
}
export function BillSplit() {
  const [units, setUnits] = useState(25),
    [people, setPeople] = useState(2);
  const total = (units * 10) / people;
  return (
    <section className="partner" id="partner">
      <div className="wrap split reveal">
        <div className="story">
          <div className="label">RentalOS Partner</div>
          <h2>
            One meter.
            <br />
            <em>Separate bills.</em>
          </h2>
          <p>
            Check the reading, split the electricity bill and show each tenant how much they owe.
            Change the units or number of tenants to see each share.
          </p>
          <details className="warning">
            <summary>
              See a meter warning
              <svg>
                <use href="#plus"></use>
              </svg>
            </summary>
            <p>Room 204 · Example</p>
            <b>1,180 is below the previous 1,245.</b>
            <p>Check the meter photo and room number before sending the bill.</p>
          </details>
          <a className="cta light" href="/for-landlords">
            Explore Partner
          </a>
          <a className="text" href="#pricing">
            See pricing
          </a>
        </div>
        <div className="bill">
          <h3>
            Electricity split <span>Example</span>
          </h3>
          <label htmlFor="units">
            Units used <strong id="used">{units} kWh</strong>
          </label>
          <input
            id="units"
            max="100"
            min="1"
            type="range"
            value={units}
            onChange={(e) => setUnits(Number(e.currentTarget.value))}
          />
          <div className="people">
            Tenants{" "}
            <div>
              <button
                aria-label="Remove a tenant"
                id="minus"
                disabled={people <= 1}
                onClick={() => setPeople((p) => Math.max(1, p - 1))}
              >
                −
              </button>
              <strong id="tenants">{people}</strong>
              <button
                aria-label="Add a tenant"
                id="plusTenant"
                disabled={people >= 8}
                onClick={() => setPeople((p) => Math.min(8, p + 1))}
              >
                +
              </button>
            </div>
          </div>
          <div className="total">
            <div>
              Per tenant
              <small id="math">
                {units} {units === 1 ? "unit" : "units"} × ₹10 ÷ {people}
              </small>
            </div>
            <output aria-live="polite" id="sum">
              {Number.isInteger(total * 100) ? "" : "≈ "}₹
              {total.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
            </output>
          </div>
        </div>
      </div>
    </section>
  );
}
export function Directory() {
  return (
    <>
      <section className="wrap ownerline">
        <div>
          <h2>
            Have a room to <em>rent?</em>
          </h2>
          <p>List it on RentalOS, then invite your tenants to manage their stay.</p>
        </div>
        <a className="cta" href="/landlord/login">
          List a property
        </a>
      </section>
      <section className="wrap directory" id="directory">
        <details>
          <summary>
            Find rooms and PGs by city{" "}
            <svg>
              <use href="#plus"></use>
            </svg>
          </summary>
          <div>
            <a href="/rooms-in/jaipur">Jaipur</a>
            <a href="/rooms-in/delhi">Delhi</a>
            <a href="/rooms-in/mumbai">Mumbai</a>
            <a href="/rooms-in/bengaluru">Bengaluru</a>
            <a href="/rooms-in/hyderabad">Hyderabad</a>
            <a href="/rooms-in/chennai">Chennai</a>
            <a href="/rooms-in/kolkata">Kolkata</a>
            <a href="/rooms-in/pune">Pune</a>
            <a href="/rooms-in/ahmedabad">Ahmedabad</a>
            <a href="/rooms-in/lucknow">Lucknow</a>
            <a href="/rooms-in/kanpur">Kanpur</a>
            <a href="/rooms-in/nagpur">Nagpur</a>
            <a href="/rooms-in/indore">Indore</a>
            <a href="/rooms-in/bhopal">Bhopal</a>
            <a href="/rooms-in/patna">Patna</a>
            <a href="/rooms-in/ranchi">Ranchi</a>
            <a href="/rooms-in/chandigarh">Chandigarh</a>
            <a href="/rooms-in/gurugram">Gurugram</a>
            <a href="/rooms-in/noida">Noida</a>
            <a href="/rooms-in/ghaziabad">Ghaziabad</a>
            <a href="/rooms-in/faridabad">Faridabad</a>
            <a href="/rooms-in/greater-noida">Greater Noida</a>
            <a href="/rooms-in/dehradun">Dehradun</a>
            <a href="/rooms-in/kota">Kota</a>
            <a href="/rooms-in/jodhpur">Jodhpur</a>
            <a href="/rooms-in/udaipur">Udaipur</a>
            <a href="/rooms-in/ajmer">Ajmer</a>
            <a href="/rooms-in/bikaner">Bikaner</a>
            <a href="/rooms-in/surat">Surat</a>
            <a href="/rooms-in/vadodara">Vadodara</a>
            <a href="/rooms-in/rajkot">Rajkot</a>
            <a href="/rooms-in/visakhapatnam">Visakhapatnam</a>
            <a href="/rooms-in/coimbatore">Coimbatore</a>
            <a href="/rooms-in/kochi">Kochi</a>
            <a href="/rooms-in/thiruvananthapuram">Thiruvananthapuram</a>
            <a href="/rooms-in/mysuru">Mysuru</a>
            <a href="/rooms-in/bhubaneswar">Bhubaneswar</a>
            <a href="/rooms-in/guwahati">Guwahati</a>
            <a href="/rooms-in/varanasi">Varanasi</a>
            <a href="/rooms-in/prayagraj">Prayagraj</a>
            <a href="/rooms-in/agra">Agra</a>
            <a href="/rooms-in/meerut">Meerut</a>
            <a href="/rooms-in/amritsar">Amritsar</a>
            <a href="/rooms-in/ludhiana">Ludhiana</a>
            <a href="/rooms-in/jalandhar">Jalandhar</a>
            <a href="/rooms-in/raipur">Raipur</a>
            <a href="/rooms-in/vijayawada">Vijayawada</a>
            <a href="/rooms-in/mangaluru">Mangaluru</a>
            <a href="/rooms-in/nashik">Nashik</a>
            <a href="/rooms-in/aurangabad">Aurangabad</a>
            <a href="/rooms-in/navi-mumbai">Navi Mumbai</a>
            <a href="/rooms-in/thane">Thane</a>
            <a href="/rooms-in/sikar">Sikar</a>
            <a href="/rooms-in/alwar">Alwar</a>
            <a href="/rooms-in/bhilwara">Bhilwara</a>
            <a href="/rooms-in/jammu">Jammu</a>
            <a href="/rooms-in/shimla">Shimla</a>
          </div>
        </details>
      </section>
    </>
  );
}
export function FAQ() {
  const { regional } = usePeriod();
  return (
    <section className="wrap how reveal" id="how">
      <h2>
        Before you <em>move in.</em>
      </h2>
      <div className="questions" data-ros={regional ? "questions" : undefined}>
        <details open>
          <summary>
            What will I pay each month?
            <svg>
              <use href="#plus"></use>
            </svg>
          </summary>
          <p>
            Check whether the rent is per bed or for the whole home. Add regular charges such as
            meals or maintenance, then check how electricity is calculated.
          </p>
        </details>
        <details>
          <summary>
            What should I check before a visit?
            <svg>
              <use href="#plus"></use>
            </svg>
          </summary>
          <p>
            Look at the room photos or video, check the move-in date and read the rules on guests,
            food and timings. Confirm any missing details with the owner.
          </p>
        </details>
        <details>
          <summary>
            Does sending a request confirm the room?
            <svg>
              <use href="#plus"></use>
            </svg>
          </summary>
          <p>
            The landlord reviews your request first. Wait for their response and review the agreed
            amount and terms before confirming.
          </p>
        </details>
        <details>
          <summary>
            Are these rooms available to book?
            <svg>
              <use href="#plus"></use>
            </svg>
          </summary>
          <p>
            Rooms can fill up quickly. Check{" "}
            <a className="text" href="/myr/browse">
              live listings
            </a>{" "}
            for availability and ask the landlord to confirm before travelling.
          </p>
        </details>
      </div>
    </section>
  );
}
export function Footer() {
  return (
    <footer>
      <div className="wrap">
        <div className="footerrow">
          <a aria-label="RentalOS" className="logo" href="#top">
            <img alt="" height="42" src="/rental-life/r.webp" width="42" />
            <span>entalos</span>
          </a>
          <a href="#reviews">Reviews</a>
          <a href="#pricing">Pricing</a>
          <a href="#android-apps">Android apps</a>
          <a href="/about">About</a>
          <a href="/how-it-works">Rental guide</a>
          <a href="/privacy">Privacy</a>
          <a href="/rental-policy">Rental policy</a>
          <a href="/contact">Contact</a>
        </div>
        <div className="footerrow extra-links">
          <a href="/downloads/tenant.apk" download type="application/vnd.android.package-archive">Tenant APK</a>
          <a href="/downloads/landlord.apk" download type="application/vnd.android.package-archive">Partner APK</a>
          <a
            href="https://www.linkedin.com/company/smartpg/"
            rel="noopener noreferrer"
            target="_blank"
          >
            LinkedIn
          </a>
          <a
            href="https://www.instagram.com/official_rentalos/"
            rel="noopener noreferrer"
            target="_blank"
          >
            Instagram
          </a>
          <a href={supportWhatsAppUrl} rel="noopener noreferrer" target="_blank">
            WhatsApp chat
          </a>
          <a href="mailto:support@rentalos.in">support@rentalos.in</a>
          <a href="tel:+919252199283">+91 92521 99283</a>
        </div>
        <p>
          © RentalOS · Guide photos are examples. Property cards show media from
          the listing.
        </p>
      </div>
    </footer>
  );
}
const stages = [
  [
    "See the room before you travel.",
    "Compare the monthly cost, watch a tour if available and read the house rules.",
    "Browse rooms",
    "#homes",
  ],
  [
    "Talk to the owner.",
    "Ask about move-in dates, visitors, meals and any extra charges before you visit.",
    "Open live listings",
    "/myr/browse",
  ],
  [
    "Request a room.",
    "Check the agreed rent and send a request. Wait for the owner to approve it before you plan the move.",
    "Review the process",
    "/how-it-works",
  ],
  [
    "Keep your stay organised.",
    "Find your room, agreed terms and monthly dues in the tenant app.",
    "Explore Tenant",
    "#android-apps",
  ],
  [
    "Check each bill.",
    "See the charges for your billing period and the due date. Submit payment proof for review.",
    "Try a bill split",
    "#partner",
  ],
  [
    "Report a problem.",
    "Tell the landlord which room needs attention and follow the repair as it progresses.",
    "See rental tools",
    "#features",
  ],
  [
    "Run your rentals.",
    "Organise booking requests, meter readings, tenant records and bills in RentalOS Partner.",
    "Compare subscriptions",
    "#pricing",
  ],
  [
    "Close out the stay.",
    "Check the final charges, notice period and settlement arrangements before handing over the keys.",
    "Read rental policy",
    "/rental-policy",
  ],
];

export function Journey() {
  const {regional}=usePeriod();
  const [step, setStep] = useState(0);
  const [title, description, label, href] = stages[step];
  return (
    <section className="journey" id="how-it-works">
      <div className="wrap block reveal">
        <div className="label">How it works</div>
        <h2>
          From room search to <em>move-out.</em>
        </h2>
        <div data-ros={regional?"steps":undefined} aria-label="Rental stages" className="steps" role="group">
          <button aria-controls="stageInfo" aria-pressed={step === 0} onClick={() => setStep(0)}>
            Discover
          </button>
          <button aria-controls="stageInfo" aria-pressed={step === 1} onClick={() => setStep(1)}>
            Connect
          </button>
          <button aria-controls="stageInfo" aria-pressed={step === 2} onClick={() => setStep(2)}>
            Book
          </button>
          <button aria-controls="stageInfo" aria-pressed={step === 3} onClick={() => setStep(3)}>
            Live
          </button>
          <button aria-controls="stageInfo" aria-pressed={step === 4} onClick={() => setStep(4)}>
            Pay
          </button>
          <button aria-controls="stageInfo" aria-pressed={step === 5} onClick={() => setStep(5)}>
            Maintain
          </button>
          <button aria-controls="stageInfo" aria-pressed={step === 6} onClick={() => setStep(6)}>
            Manage
          </button>
          <button aria-controls="stageInfo" aria-pressed={step === 7} onClick={() => setStep(7)}>
            Move
          </button>
        </div>
        <div aria-live="polite" className="stageInfo" id="stageInfo">
          <div key={step}>
            <h3>{title}</h3>
            <p>{description}</p>
          </div>
          <a className="text" href={href}>
            {label}
          </a>
        </div>
      </div>
    </section>
  );
}

const featuredCities = KNOWN_CITIES.slice(0, 10).map((city) => ({
  city,
  slug: slugifyCity(city),
  photo: photos.find((p) => p.city === city),
}));
function CityRail() {
  const off=useCardMotion();
  const { regional } = usePeriod();
  const rail = useRef<HTMLDivElement>(null);
  const { data: available } = useQuery({
    queryKey: ["public-rental-cities"],
    queryFn: () => getAvailableRentalCities(),
    staleTime: 300000,
    retry: 1,
  });
  function slide(direction: number) {
    const row = rail.current;
    if (!row || !row.firstElementChild) return;
    const step =
      row.firstElementChild.getBoundingClientRect().width +
      parseFloat(getComputedStyle(row).columnGap);
    row.scrollBy({
      left: direction * step * Math.max(1, Math.round(row.clientWidth / step)),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  return (
    <section className="wrap block city reveal" id="cities">
      <div className="heading">
        <h2>
          Explore <em>cities.</em>
        </h2>
        <div className="controls">
          <button
            type="button"
            className="outline"
            aria-label="Previous cities"
            onClick={() => slide(-1)}
          >
            ←
          </button>
          <button
            type="button"
            className="outline"
            aria-label="Next cities"
            onClick={() => slide(1)}
          >
            →
          </button>
          <a
            className="text"
            href="#directory"
            onClick={() => {
              const el = document.querySelector<HTMLDetailsElement>("#directory details");
              if (el) el.open = true;
            }}
          >
            All cities
          </a>
        </div>
      </div>
      <div data-ros={regional?"cities":undefined} data-motion={off?"off":"on"} className="cityrow" ref={rail}>
        {featuredCities.map(({ city, slug, photo }, index) => regional ? (
          <Postcard key={slug} slug={slug} city={city} alt={photo?.landmark ?? city}
            src={(index<4?"/rental-life/":"/cities/")+slug+".webp"}/>
        ) : (
          <a className="citybox" key={slug} href={"/rooms-in/" + slug}>
            <img
              alt={photo?.landmark ?? city}
              loading="lazy"
              decoding="async"
              src={(index < 4 ? "/rental-life/" : "/cities/") + slug + ".webp"}
            />
            <span>
              <b>{city}</b>
              <small>{available && !available.includes(slug) ? "Upcoming" : "Browse rooms"}</small>
            </span>
          </a>
        ))}
      </div>
      <details className="credits">
        <summary>Landmark photo credits</summary>
        <p>
          <a href="https://commons.wikimedia.org/wiki/File:East_facade_Hawa_Mahal_Jaipur_from_ground_level_(July_2022)_-_img_01.jpg">
            Hawa Mahal
          </a>{" "}
          · Chainwit. · <a href="https://creativecommons.org/licenses/by-sa/4.0">CC BY-SA 4.0</a> ·
          cropped for display
        </p>
        <p>
          <a href="https://commons.wikimedia.org/wiki/File:India_Gate_front.jpg">India Gate</a> ·
          AKS.9955 · <a href="https://creativecommons.org/licenses/by-sa/4.0">CC BY-SA 4.0</a> ·
          cropped for display
        </p>
        <p>
          <a href="https://commons.wikimedia.org/wiki/File:Gateway_of_India_,_Mumbai,_India.jpg">
            Gateway of India
          </a>{" "}
          · Sachinyadav99990 ·{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0">CC BY-SA 4.0</a> · cropped for
          display
        </p>
        <p>
          <a href="https://commons.wikimedia.org/wiki/File:Lighting_of_Vidhana_Soudha.jpg">
            Vidhana Soudha
          </a>{" "}
          · Yashaswi.jayakumar ·{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0">CC BY-SA 4.0</a> · cropped for
          display
        </p>
        {featuredCities.slice(4).map(
          ({ city, photo }) =>
            photo && (
              <p key={city}>
                <a href={photo.source}>{photo.landmark}</a> · {photo.artist || "Wikimedia Commons"}{" "}
                ·{" "}
                {photo.licenseUrl ? <a href={photo.licenseUrl}>{photo.license}</a> : photo.license}{" "}
                · cropped for display
              </p>
            ),
        )}
      </details>
    </section>
  );
}
