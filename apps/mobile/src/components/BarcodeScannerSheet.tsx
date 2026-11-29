import React, { useEffect } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";

export function BarcodeScannerSheet({ visible, onClose, onScan, palette }: {
  visible: boolean; onClose: () => void; onScan: (value: string) => void;
  palette: { ink: string; white: string; blue: string; muted: string; pale: string };
}) {
  const [permission, requestPermission] = useCameraPermissions();
  useEffect(() => { if (visible && permission && !permission.granted && permission.canAskAgain) void requestPermission(); }, [visible, permission, requestPermission]);
  const styles = StyleSheet.create({
    scrim: { flex: 1, backgroundColor: "rgba(0,0,0,.75)", justifyContent: "center", padding: 18 },
    panel: { width: "100%", maxWidth: 480, height: 540, maxHeight: "90%", alignSelf: "center", borderRadius: 22, overflow: "hidden", backgroundColor: palette.white },
    top: { minHeight: 56, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: palette.white },
    title: { color: palette.ink, fontSize: 17, fontWeight: "800" }, close: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", backgroundColor: palette.pale, borderRadius: 13 }, closeText: { color: palette.muted, fontSize: 15, fontWeight: "700" },
    camera: { flex: 1 }, center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 10 },
    copy: { color: palette.muted, fontSize: 14, textAlign: "center" }, action: { minHeight: 46, paddingHorizontal: 16, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: palette.blue }, actionText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
    footer: { color: palette.muted, fontSize: 13, padding: 13, textAlign: "center" },
  });
  const scanned = (result: BarcodeScanningResult) => {
    if (!result.data) return;
    onScan(result.data);
    onClose();
  };
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <View style={styles.scrim}><View style={styles.panel}>
      <View style={styles.top}><Text style={styles.title}>Scan item barcode</Text><Pressable accessibilityRole="button" accessibilityLabel="Close scanner" style={styles.close} onPress={onClose}><Text style={styles.closeText}>Close</Text></Pressable></View>
      {!permission ? <View style={styles.center}><ActivityIndicator color={palette.blue} /></View>
        : !permission.granted ? <View style={styles.center}><Text style={styles.copy}>Camera permission is needed to scan an item barcode.</Text>{permission.canAskAgain && <Pressable style={styles.action} onPress={() => void requestPermission()}><Text style={styles.actionText}>Allow camera</Text></Pressable>}</View>
        : <><CameraView style={styles.camera} facing="back" barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "qr"] }} onBarcodeScanned={scanned} /><Text style={styles.footer}>Hold the barcode inside the camera view.</Text></>}
    </View></View>
  </Modal>;
}
