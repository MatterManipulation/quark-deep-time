import { defineUi } from "@matter/sdk/window";
import { Andromeda } from "./Andromeda.tsx";
import { createCosmicWeb } from "./cosmicweb-art.ts";
import { GalacticYear } from "./GalacticYear.tsx";
import { createIsland } from "./island-art.ts";
import { createMoonbirth } from "./moonbirth-art.ts";
import { createNewWorlds } from "./newworlds-art.ts";
import { createStarNursery } from "./nursery-art.ts";
import { createQuasar } from "./quasar-art.ts";
import { SceneStage } from "./SceneStage.tsx";
import { createSupernova } from "./supernova-art.ts";
import "./styles.css";

export default defineUi({
  backgrounds: {
    "galactic-year": GalacticYear,
    andromeda: Andromeda,
    "cosmic-web": (props) => <SceneStage make={createCosmicWeb} {...props} />,
    quasar: (props) => <SceneStage make={createQuasar} {...props} />,
    "star-nursery": (props) => <SceneStage make={createStarNursery} {...props} />,
    "new-worlds": (props) => <SceneStage make={createNewWorlds} {...props} />,
    supernova: (props) => <SceneStage make={createSupernova} {...props} />,
    "birth-of-the-moon": (props) => <SceneStage make={createMoonbirth} {...props} />,
    island: (props) => <SceneStage make={createIsland} {...props} />,
  },
});
