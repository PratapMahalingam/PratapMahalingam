"""EVA probe list: employers in the owner's priority industries and countries on public ATS boards. Names are guesses to PROBE;
only a successful live scan registers a board (see elsewhere.registry.probe_and_register)."""
EVA_CANDIDATES = {
 "greenhouse": ["planetlabs", "spireglobal", "astranis", "iceye", "satellogic", "capellaspace", "hawkeye360", "rocketlab", "axiomspace", "relativity",
                "crusoe", "lambdalabs", "coreweave", "nscale", "fluidstack", "vast", "equinix", "digitalocean", "cloudflare", "fastly",
                "octopusenergy", "kraken", "sunnova", "fluenceenergy", "form-energy", "habitatenergy", "tibber", "1komma5grad", "enpal", "zeroavia",
                "grab", "shopee", "sea", "ninjavan", "carousell", "propertyguru", "careem", "talabat", "noon", "tabby", "tamara", "kitopi",
                "chainalysis", "elliptic", "recordedfuture", "bitsight", "securityscorecard", "coalition", "at-bay", "cowbell",
                "wartsila", "kpler", "windward", "spire", "vortexa", "signalocean", "flexport", "sennder", "forto"],
 "lever": ["iceye", "kpler", "vortexa", "tabby", "tamara", "careem", "airwallex", "nium", "xendit", "ninjavan", "foodpanda", "lalamove", "zilingo",
           "satellogic", "unseenlabs", "openspace", "d-orbit", "exotrail", "loft", "aliena", "astroscale", "clearspace", "leolabs"],
 "ashby": ["astroscale", "leolabs", "slingshot", "muon", "true-anomaly", "k2space", "apex", "hadrian", "anduril", "helsing", "quantum-systems",
           "crusoe", "lambda", "together", "fireworks", "baseten", "tenstorrent", "groq", "cerebras", "etched", "lightmatter", "sambanova"],
 "smartrecruiters": ["Wartsila", "Vestas", "Orsted", "Equinor", "Ericsson", "Nokia", "Infineon", "NXP", "STMicroelectronics", "ASML", "ABB", "Siemens",
                     "DPWorld", "ADNOC", "Masdar", "Mubadala", "G42", "e&", "du", "Etisalat", "Singtel", "StarHub", "Temasek", "GIC", "DBS", "OCBC", "UOB"],
}
