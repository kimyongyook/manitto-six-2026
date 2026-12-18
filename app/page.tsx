import { WinterTrain } from "./winter-train";
import { DayTrip } from "./day-trip";
import "./trip.css";

export default function Home() {
  return <DayTrip art={<WinterTrain/>} initialTime={Date.now()}/>;
}
