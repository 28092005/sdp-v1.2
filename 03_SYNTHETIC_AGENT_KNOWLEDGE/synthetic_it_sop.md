# DEMO STANDARD OPERATING PROCEDURE (SOP): IT & NETWORK SERVICES
> **DISCLAIMER / PROVENANCE: SYNTHETIC_DEMO**
> This document is a synthetic operational demonstration procedure for research evaluation only. It is NOT an official institutional policy of KLE Technological University.

## SOP-IT-01: Wireless Network (Wi-Fi) Connectivity Issues
### Scope
Applies to campus Wi-Fi access points in Academic Labs (Lab 1, Lab 2, Lab 3, CCP Lab, BCA Lab, MCS Labs) and departmental corridors.

### Diagnostic Procedure
1. **Scope Determination:**
   - Determine whether failure is single-client or multi-client.
   - If entire lab/room is affected, check the PoE (Power over Ethernet) Gigabit switch port on the floor distribution rack.
2. **Access Point Diagnostics:**
   - Verify Cisco Catalyst / Aruba AP status light:
     - Solid Green: Normal operation.
     - Blinking Amber: Link loss with core controller or DHCP exhaustion.
     - Dark / Off: PoE injector failure or physical cable unplugged.
3. **Corrective Sequence:**
   - Execute remote PoE port bounce from Network Management Room (SF_NETWORK_MGMT).
   - Review 802.1X RADIUS server authentication logs for expired user certificates or quota limits.
   - Assign to Network Technician (e.g., Demo Network Technician, STAFF_004).
   - Expected turnaround: Within 45 minutes during instructional lab hours.

## SOP-IT-02: Lab Workstation & Peripheral Malfunctions
### Scope
Applies to desktop PCs, monitor displays, OS crashes, and Xerox/print peripherals.
1. **Lab Desktop Breakdown:**
   - If blue-screen / boot freeze: Check PXE network boot sequence and local SSD SMART status.
   - If software environment missing: Trigger master ghost image deployment via central PXE server.
2. **Reprographic / Copier Breakdowns (FAC_XEROX):**
   - Check paper cassette size mismatch, foreign object in ADF feeder, and toner container level.
   - Assign to Demo Reprographics Technician (STAFF_005).
