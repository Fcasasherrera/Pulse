// Paso 1 de la migración: tipos permisivos. Los scripts aún se comunican por window.*;
// se irán tipando conforme rpg/room/boot pasen a TypeScript.
export {};
declare global {
  interface Window {
    PULSE: any;
    PULSE_SERVER: { secret: string } | undefined;
    PULSE_RPG: any;
    PulseApp: any;
    PulseLogo: any;
    drawRPG?: () => void;
    drawBase?: () => void;
    drawRoomCrop?: (cv: HTMLCanvasElement, t: number) => void;
  }
}
