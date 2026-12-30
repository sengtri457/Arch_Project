import Beams from "@/components/Beams"
import { Reveal } from "@/components/reveal"

const SERVICES = [
  {
    title: "Exterior Visualization",
    description:
      "Stunning exterior renders showcasing your building design in its environment with realistic lighting and materials.",
  },
  {
    title: "Interior Visualization",
    description:
      "Photorealistic interior renders that capture the atmosphere, materials, and spatial qualities of your design.",
  },
  {
    title: "Aerial & Drone Views",
    description:
      "Bird's eye perspectives and aerial shots perfect for master planning and large-scale developments.",
  },
  {
    title: "Animation & Virtual Tours",
    description: "Dynamic walkthroughs and animations that bring your project to life with cinematic quality.",
  },
]

export function ServicesSection() {
  return (
    <section id="services" className="relative bg-background p-12 md:p-20 min-h-screen flex flex-col justify-center overflow-hidden" suppressHydrationWarning>
      {/* Animated beams background */}
      <div className="absolute inset-0" suppressHydrationWarning>
        <Beams
          beamWidth={2}
          beamHeight={15}
          beamNumber={12}
          lightColor="#ffffff"
          speed={2}
          noiseIntensity={1.75}
          scale={0.2}
          rotation={0}
        />
      </div>

      {/* Darkens the beams so the text stays readable */}
      <div aria-hidden="true" className="absolute inset-0 bg-black/55" />
      
      {/* Content */}
      <div className="container mx-auto px-6 relative z-10" suppressHydrationWarning>
        <Reveal>
          <h3 className="text-5xl md:text-6xl font-bold text-foreground mb-12 text-center">Our Services</h3>
        </Reveal>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-6xl mx-auto">
          {SERVICES.map((service, index) => (
            <Reveal key={service.title} delay={index * 0.12}>
              <div className="group h-full border-l-4 border-primary pl-6 transition-transform duration-300 ease-out hover:translate-x-2 motion-reduce:transform-none">
                <h4 className="text-xl font-semibold text-foreground mb-2 transition-colors duration-300 group-hover:text-primary">
                  {service.title}
                </h4>
                <p className="text-muted-foreground">{service.description}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

