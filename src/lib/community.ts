export const SURVEY_URL = "https://www.rentalos.in/survey";
export const roles = {
  tenant: ["Tenant", "किरायेदार"],
  landlord: ["Landlord", "मकान मालिक"],
};
export const channels = {
  contacts: ["Friends or family", "दोस्त या परिवार"],
  group: ["WhatsApp or local groups", "वॉट्सऐप या स्थानीय समूह"],
  online: ["Property app or website", "ऐप या वेबसाइट"],
  broker: ["Broker", "दलाल"],
  street: ["To-let board or field visit", "बोर्ड या खुद जाकर"],
  none: ["Haven’t tried yet", "अभी कोशिश नहीं की"],
};
export const problems = {
  tenant: {
    stale: ["Room already taken", "कमरा पहले ही जा चुका था"],
    cost: ["Unexpected charges", "बाद में बताए गए खर्च"],
    match: ["Photos didn’t match", "फोटो और जगह में फ़र्क"],
    contact: ["No reply", "जवाब नहीं मिला"],
  },
  landlord: {
    leads: ["Enquiries with no visit", "पूछताछ के बाद कोई मिलने नहीं आया"],
    dues: ["Late payments", "देरी से किराया"],
    proof: ["Payment or deposit disputes", "भुगतान या जमा राशि पर विवाद"],
    listing: ["Listing takes too long", "विज्ञापन देने में ज़्यादा समय"],
  },
};
export const frictionFor = (role: string) => ({
  ...(role === "landlord" ? problems.landlord : problems.tenant),
  other: ["Something else", "कुछ और"],
  none: ["No problem / not applicable", "कोई समस्या नहीं या लागू नहीं"],
});
export const evidence = {
  friend: ["A recommendation from someone I know", "जान-पहचान वाले की सलाह"],
  local: ["A nearby user showing how they use it", "आसपास के किसी उपयोगकर्ता का अनुभव"],
  review: ["Reviews from other users, including criticism", "दूसरे लोगों की राय, कमियाँ भी"],
  cost: ["All charges before a visit", "जगह देखने से पहले सभी खर्च"],
  trial: ["Trying it without sharing documents", "दस्तावेज़ दिए बिना आज़माना"],
  privacy: ["Knowing who can see my data", "जानना कि मेरी जानकारी कौन देख सकता है"],
  none: ["None of these / not sure", "इनमें से कोई नहीं या पता नहीं"],
};
export const sources = ["landing", "whatsapp", "group", "instagram", "app", "direct"] as const;
export type ReviewRole = "tenant" | "landlord";
export type PublicReview = {
  consented_at: string;
  display_name: string;
  stars: number;
  body: string;
};
export type ModeratedReview = PublicReview & {
  id: string;
  role: ReviewRole;
  consented_at: string;
  state: "published" | "pending" | "hidden";
};

export const kinds = [
  "text",
  "paragraph",
  "number",
  "phone",
  "email",
  "date",
  "select",
  "radio",
] as const;
export type Pair = [string, string];
export type Question = {
  key: string;
  label: Pair;
  kind: (typeof kinds)[number];
  required: boolean;
  options: Record<string, string[]>;
};
export type SurveyForm = {
  id: string;
  title: string;
  intro: string;
  title_hi: string;
  intro_hi: string;
  preset: boolean;
  questions: Question[];
  accepting: boolean;
  featured: boolean;
  popup: boolean;
  starts_at: string | null;
  ends_at: string | null;
  notify_once: boolean;
  notified_at: string | null;
};
export type SurveyResponse = {
  answers: Record<string, string>;
  source: string;
  created_at: string;
};
export const categories = {
  flat: ["Apartment / Flat", "फ़्लैट"],
  house: ["House / Villa", "मकान या विला"],
  room: ["Room", "कमरा"],
  pg: ["Paying guest (PG)", "पेइंग गेस्ट (पीजी)"],
  hostel: ["Hostel", "छात्रावास"],
  shared: ["Shared room", "साझा कमरा"],
  shop: ["Shop", "दुकान"],
  office: ["Office", "कार्यालय"],
  showroom: ["Showroom", "प्रदर्शनी कक्ष"],
  godown: ["Godown / Warehouse", "गोदाम"],
  plot: ["Plot / Land", "भूखंड या ज़मीन"],
  other: ["Other / undecided", "अन्य या तय नहीं"],
};
export const willing = {
  yes: ["Yes, I would try it", "हाँ, मैं इसे आज़माना चाहूँगा"],
  demo: ["After a demonstration", "इस्तेमाल का तरीका देखने के बाद"],
  maybe: ["Maybe later", "शायद बाद में"],
  no: ["No, not currently", "नहीं, अभी नहीं"],
};
function q(
  key: string,
  label: Pair,
  kind: Question["kind"] = "text",
  options: Question["options"] = {},
  required = true,
): Question {
  return { key, label, kind, options, required };
}
export function rentalSteps(role: string): Question[][] {
  return [
    [
      q("role", ["Are you a landlord or a tenant?", "आप मकान मालिक हैं या किरायेदार?"], "radio", {
        landlord: roles.landlord,
        tenant: roles.tenant,
      }),
    ],
    [
      q("occupation", ["Occupation", "व्यवसाय या पेशा"]),
      q("city", ["City or town", "शहर या कस्बा"]),
      q("locality", ["Area or locality", "इलाका या मोहल्ला"]),
      q("category", ["Property type", "संपत्ति का प्रकार"], "select", categories),
      ...(role === "landlord"
        ? [
            q("units", ["Total rooms or rental units", "कुल कमरे या किराये की इकाइयाँ"], "number"),
            q("available", ["How many are vacant now?", "अभी कितने खाली हैं?"], "number"),
          ]
        : [q("rent", ["Monthly rent or budget (₹)", "मासिक किराया या बजट (₹)"], "number")]),
    ],
    role === "landlord"
      ? [
          q("building_name", ["Building or property name", "भवन या संपत्ति का नाम"]),
          q(
            "building_description",
            [
              "Describe your building, facilities and available spaces",
              "भवन, सुविधाओं और खाली जगह का विवरण दें",
            ],
            "paragraph",
          ),
        ]
      : [
          q("building_name", [
            "Name of the building where you live",
            "जिस भवन में आप रहते हैं उसका नाम",
          ]),
          q(
            "landlord_mobile",
            [
              "Landlord’s mobile number, only with their permission",
              "मकान मालिक की अनुमति हो तभी उनका मोबाइल नंबर लिखें",
            ],
            "phone",
            {},
            false,
          ),
        ],
    [
      q(
        "channel",
        ["Where did you start last time?", "पिछली बार आपने कहाँ से शुरुआत की?"],
        "select",
        channels,
      ),
      q(
        "friction",
        ["What was your biggest difficulty?", "सबसे बड़ी परेशानी क्या थी?"],
        "select",
        frictionFor(role),
      ),
      q(
        "evidence",
        [
          "What would help you trust a rental service?",
          "किराये की सेवा पर भरोसा करने में किससे मदद मिलेगी?",
        ],
        "select",
        evidence,
      ),
      q(
        "willing",
        ["Would you use RentalOS?", "क्या आप RentalOS का उपयोग करेंगे?"],
        "radio",
        willing,
      ),
    ],
    [
      q("name", ["Your name", "आपका नाम"]),
      q("mobile", ["Indian mobile number", "भारतीय मोबाइल नंबर"], "phone"),
      q(
        "suggestion",
        ["What should we improve first?", "हमें सबसे पहले क्या सुधारना चाहिए?"],
        "paragraph",
        {},
        false,
      ),
    ],
  ];
}
export function stepsFor(form: Pick<SurveyForm, "preset" | "questions">, role: string) {
  if (form.preset) return rentalSteps(role);
  return Array.from({ length: Math.ceil(form.questions.length / 5) }, (_, i) =>
    form.questions.slice(i * 5, i * 5 + 5),
  );
}
export const REVIEW_PREVIEW = 15;
export const surveyKey = (id: string) => "rentalos-survey-v2-" + id;
export function formUrl(id: string) {
  return SURVEY_URL + "?form=" + id;
}
