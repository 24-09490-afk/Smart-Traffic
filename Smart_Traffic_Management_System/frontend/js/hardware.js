/* Hardware integration seam (ESP32 / ESP32-CAM) - NOT connected yet.

   A static web page cannot talk to ESP32 hardware through LocalStorage; LocalStorage is only browser-side storage.
   Something has to carry the sensor data from the device to the browser. Realistic options (see README):
     - Web Serial (Chrome/Edge desktop; works from HTTPS pages such as GitHub Pages)
     - MQTT over secure WebSockets (wss://) through a broker
     - A small bridge service/gateway that exposes HTTPS endpoints (an http:// ESP32 is blocked as mixed content from an https:// page)

   Whatever transport you add later, feed its readings into the app through the two ingest functions below.
   They write to the same storage as the simulation, so the dashboard, analytics and logs show hardware data unchanged.
   Until a transport is registered, status() reports "not connected" and the simulation uses simulated vehicles. */
(function () {
  'use strict';

  let transport = null;

  const HardwareBridge = {
    /** Register a transport: { name, connect(), disconnect() }. Not used yet. */
    registerTransport(t) { transport = t; },
    status() {
      return transport
        ? { connected: false, source: transport.name, message: 'Transport registered; call connect().' }
        : { connected: false, source: 'simulation', message: 'No ESP32 / ESP32-CAM transport configured. Using simulated vehicle data.' };
    },
    async connect() {
      if (!transport) throw new Error('No hardware transport is configured. See the "Hardware integration" section of the README.');
      return transport.connect();
    },
    /** Same payload as the simulation's snapshot: { state, mode, total_waiting, total_passed, emergency_active, directions:[4] } */
    ingestSnapshot(payload) { return window.TrafficStorage.saveTraffic(payload); },
    /** { vehicle_type: 'Ambulance'|'Fire truck', direction, movement, event_status } */
    ingestEmergency(event) { return window.TrafficStorage.saveEmergency(event); },
  };

  window.HardwareBridge = HardwareBridge;
})();
