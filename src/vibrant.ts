// The colour reader, set up for the browser only. (The all-in-one package also
// brings an image reader for servers, with known security warnings.)
import { BasicPipeline, Vibrant } from "@vibrant/core";
import { DefaultGenerator } from "@vibrant/generator-default";
import { BrowserImage } from "@vibrant/image-browser";
import { MMCQ } from "@vibrant/quantizer-mmcq";

Vibrant.DefaultOpts.quantizer = "mmcq";
Vibrant.DefaultOpts.generators = ["default"];
Vibrant.DefaultOpts.filters = ["default"];
Vibrant.DefaultOpts.ImageClass = BrowserImage;
// eslint-disable-next-line react-hooks/rules-of-hooks -- not a React hook, only named like one
Vibrant.use(
  new BasicPipeline().filter
    // Skip see-through and plain white pixels.
    .register("default", (r: number, g: number, b: number, a: number) => a >= 125 && !(r > 250 && g > 250 && b > 250))
    .quantizer.register("mmcq", MMCQ)
    .generator.register("default", DefaultGenerator)
);

export { Vibrant };
