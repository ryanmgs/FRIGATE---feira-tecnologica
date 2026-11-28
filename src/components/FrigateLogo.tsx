
import frigateIcon from "../assets/FRIGATE-ICON.png";

type FrigateLogoProps = {
  className?: string;
  alt?: string;
};

export default function FrigateLogo({
  className = "",
  alt = "FRIGATE",
}: FrigateLogoProps) {
  return (
    <img
      src={frigateIcon}
      alt={alt}
      className={className}
      draggable={false}
    />
  );
}
