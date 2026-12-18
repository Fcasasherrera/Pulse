// Orden de arranque (igual que los <script> de antes): pantalla de carga → dashboard → RPG → Base.
import "./demo-guard";   // primero: respalda/restaura tu progreso local al entrar/salir del demo
import "./boot.js";
import "./app";
import "./rpg.js";
import "./room.js";
