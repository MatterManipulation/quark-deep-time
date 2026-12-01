import { defineUi } from "@matter/sdk/window";
import { Andromeda } from "./Andromeda.tsx";
import { GalacticYear } from "./GalacticYear.tsx";
import "./styles.css";

export default defineUi({
  backgrounds: { "galactic-year": GalacticYear, andromeda: Andromeda },
});
