import { Link } from 'react-router-dom';

import Button from '../components/Button.jsx';

export default function NotFoundPage() {
  return (
    <div className="grid min-h-screen place-items-center bg-background p-4 text-center">
      <div>
        <p className="text-display-lg font-bold text-primary">404</p>
        <p className="mt-2 text-body-md text-on-surface-variant">This page doesn&apos;t exist.</p>
        <Button as={Link} to="/" icon="arrow_back" className="mt-4">
          Back to dashboard
        </Button>
      </div>
    </div>
  );
}
