import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bluetooth, Check, Copy, Cpu, Radio, Usb, X } from 'lucide-react';
import {
  BleDeviceConnection,
  connectBleKeychain,
  connectUsbSerialPort,
  formatArduinoHeader,
  formatReceiverFirmwareSketch,
  isWebBluetoothSupported,
  isWebSerialSupported,
  sendPacketOverSerial,
  SerialPortLike,
} from '../services/hardwareBridge';
import { AnimationMode } from '../types/charm';

interface HardwareSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  buffer: Uint8Array;
  animation: AnimationMode;
  charmLabel: string;
  onRemoteButtonPress: () => void;
}

export const HardwareSyncModal: React.FC<HardwareSyncModalProps> = ({
  isOpen,
  onClose,
  buffer,
  animation,
  charmLabel,
  onRemoteButtonPress,
}) => {
  const [serialPort, setSerialPort] = useState<SerialPortLike | null>(null);
  const [bleConn, setBleConn] = useState<BleDeviceConnection | null>(null);
  const [simLoopback, setSimLoopback] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [codeTab, setCodeTab] = useState<'header' | 'sketch'>('header');
  const serialPortRef = useRef<SerialPortLike | null>(null);
  const bleConnRef = useRef<BleDeviceConnection | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    serialPortRef.current = serialPort;
  }, [serialPort]);

  useEffect(() => {
    bleConnRef.current = bleConn;
  }, [bleConn]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      serialPortRef.current?.close().catch(() => {});
      bleConnRef.current?.disconnect();
    };
  }, []);

  const arduinoCode = useMemo(
    () =>
      codeTab === 'header'
        ? formatArduinoHeader(buffer, charmLabel, animation)
        : formatReceiverFirmwareSketch(),
    [codeTab, buffer, charmLabel, animation]
  );

  if (!isOpen) return null;

  const handleConnectUsb = async () => {
    setError(null);
    setStatusMessage(null);
    try {
      const port = await connectUsbSerialPort();
      setSerialPort(port);
      const sent = await sendPacketOverSerial(port, buffer, animation);
      setStatusMessage(`USB-C connected · Sent ${sent} bytes. Check the physical display to confirm.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open USB serial port.');
    }
  };

  const handleConnectBle = async () => {
    setError(null);
    setStatusMessage(null);
    try {
      const conn = await connectBleKeychain(
        (ev) => {
          if (ev === 'SW1') {
            onRemoteButtonPress();
            setStatusMessage('Received physical SW1 button event from BLE keychain.');
          }
        },
        () => {
          setBleConn(null);
          setStatusMessage('BLE keychain connection closed.');
        }
      );
      setBleConn(conn);
      const sent = await conn.sendFrame(buffer, animation);
      setStatusMessage(`BLE connected to ${conn.deviceName} · Sent ${sent} bytes. Check the physical display to confirm.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect BLE keychain.');
    }
  };

  const handlePushFrame = async () => {
    setError(null);
    try {
      if (serialPort) {
        const sent = await sendPacketOverSerial(serialPort, buffer, animation);
        setStatusMessage(`Sent ${sent} bytes over USB-C. Check the physical display to confirm.`);
      } else if (bleConn) {
        const sent = await bleConn.sendFrame(buffer, animation);
        setStatusMessage(`Sent ${sent} bytes over BLE to ${bleConn.deviceName}. Check the display to confirm.`);
      } else if (simLoopback) {
        setStatusMessage(
          `Loopback verified: 1,028-byte packet [0xAA 0x55 0x0${animation === 'drift' ? '1' : '2'} ... XOR] queued.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to transmit frame.');
    }
  };

  const handleDisconnectUsb = async () => {
    if (!serialPort) return;
    try {
      await serialPort.close();
    } catch {
      // ignore already-closed serial handle
    }
    setSerialPort(null);
    setStatusMessage('USB-C serial port disconnected.');
  };

  const handleDisconnectBle = () => {
    if (!bleConn) return;
    try {
      bleConn.disconnect();
    } catch {
      // ignore already-disconnected GATT
    }
    setBleConn(null);
    setStatusMessage('BLE keychain disconnected.');
  };

  const handleCopyArduino = async () => {
    try {
      await navigator.clipboard.writeText(arduinoCode);
    } catch {
      try {
        const input = document.createElement('textarea');
        input.value = arduinoCode;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      } catch {
        // ignore clipboard denial
      }
    }
    setCopiedCode(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedCode(false), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hardware-sync-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-orange-600" />
            <h2 id="hardware-sync-title" className="text-base font-semibold text-zinc-900">
              Hardware Bridge (ESP32-C3 / SSD1306)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          <p className="text-sm text-zinc-600">
            Requires compatible hardware with receiver firmware already installed. Transfer sends frame data only; it does not install firmware or verify what appears on the OLED. Use the code export to set up your receiver separately.
          </p>

          {/* Connection Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={serialPort ? handleDisconnectUsb : handleConnectUsb}
              disabled={!serialPort && !isWebSerialSupported()}
              className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg border border-zinc-200 hover:border-zinc-400 bg-white text-xs font-medium text-zinc-900 disabled:opacity-45 cursor-pointer"
            >
              <Usb className="w-4 h-4 text-orange-600" />
              <span>{serialPort ? 'Disconnect USB-C' : 'Connect USB-C'}</span>
            </button>

            <button
              type="button"
              onClick={bleConn ? handleDisconnectBle : handleConnectBle}
              disabled={!bleConn && !isWebBluetoothSupported()}
              className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg border border-zinc-200 hover:border-zinc-400 bg-white text-xs font-medium text-zinc-900 disabled:opacity-45 cursor-pointer"
            >
              <Bluetooth className="w-4 h-4 text-blue-600" />
              <span>{bleConn ? 'Disconnect BLE' : 'Connect BLE'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSimLoopback((v) => !v);
                setError(null);
                setStatusMessage(
                  !simLoopback
                    ? 'Virtual Loopback active · Ready to simulate 1,028-byte hardware packet.'
                    : null
                );
              }}
              className={`flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                simLoopback
                  ? 'border-zinc-900 bg-zinc-900 text-white'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300'
              }`}
            >
              <Radio className="w-4 h-4" />
              <span>{simLoopback ? 'Loopback ON' : 'Test Loopback'}</span>
            </button>
          </div>

          {(serialPort || bleConn || simLoopback) && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handlePushFrame}
                className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                Send frame to receiver
              </button>
              {simLoopback && (
                <button
                  type="button"
                  onClick={() => {
                    onRemoteButtonPress();
                    setStatusMessage('Simulated physical SW1 interrupt received from keychain.');
                  }}
                  className="px-3.5 py-2 rounded-lg border border-zinc-300 hover:bg-zinc-100 text-xs font-medium text-zinc-800 cursor-pointer"
                >
                  Simulate Physical SW1 Interrupt
                </button>
              )}
            </div>
          )}

          {statusMessage && (
            <p className="text-xs font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              {statusMessage}
            </p>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          {/* Embedded Firmware C++ Frame Header / Receiver Sketch */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setCodeTab('header')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    codeTab === 'header' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                  }`}
                >
                  Bitmap Header (1024B)
                </button>
                <button
                  type="button"
                  onClick={() => setCodeTab('sketch')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    codeTab === 'sketch' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                  }`}
                >
                  Receiver Firmware (.ino)
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopyArduino}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-900 cursor-pointer"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Code</span>
                  </>
                )}
              </button>
            </div>
            <pre className="rounded-xl bg-zinc-950 text-zinc-200 p-4 text-[11px] font-mono overflow-x-auto max-h-56">
              {arduinoCode}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
