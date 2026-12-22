# EIFFEL Water Treatment Plant

โรงงานผลิตน้ำประปาจำลอง 10 ขั้นตอน รวม PLC, SCADA และ PID control ไว้ในหน้าเว็บเดียว ใช้สำหรับเรียนรู้และฝึกแก้ปัญหา

## หน้าจอ

- **Overview** ผัง P&ID ของทั้งโรงงาน คลิกอุปกรณ์เพื่อเปิด Faceplate
- **Control** Setpoint, AUTO/MANUAL, สารเคมี, ปั๊ม Duty/Standby และโหลดจากภายนอก (ความต้องการใช้น้ำ, ความขุ่นน้ำดิบ)
- **Sequence** ลำดับ Startup, Shutdown และ Backwash
- **PID Tuning** ทดสอบ Setpoint Step และ Disturbance วัด Rise Time, Overshoot, Settling Time, Steady-State Error, IAE และเทียบ P / PI / PID
- **PLC** Digital I/O, Analog I/O, Ladder Logic และ Timer
- **Alarms** รายการแจ้งเตือน, Alarm History และ First-out
- **Historian** กราฟย้อนหลัง บันทึกการทดลองไว้เปิดดูใหม่ และส่งออก CSV
- **Engineering** Tag, Scaling, Interlock และเกณฑ์คุณภาพน้ำ พร้อมตรวจค่าที่ขัดแย้งกัน
- **Network** จำลอง PLC Disconnect, Latency, Packet Loss, Timeout และ Signal Loss
- **Training** สุ่มเหตุเสียให้วิเคราะห์และแก้ไข

## วิธีใช้

เปิด `index.html` ในเบราว์เซอร์ ไม่ต้องติดตั้งหรือ build ค่าที่ตั้งและผลการทดลองเก็บในเบราว์เซอร์ของผู้ใช้แต่ละคน

## แบบจำลอง

อัตราไหลคำนวณจากจุดตัดของ Pump Curve กับแรงดันตกในวาล์ว ท่อ และกรอง ระดับถังคำนวณจาก Mass Balance และวาล์วเคลื่อนที่ได้จำกัดความเร็ว ค่าคงที่ตั้งให้เหมาะกับการเรียนรู้ ไม่ได้มาจากโรงงานจริง จึงไม่ควรใช้ออกแบบหรือควบคุมโรงงานจริง